using System;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Dyad.Native
{
    /// <summary>
    /// Lightweight non-blocking Discord Rich Presence IPC client over \\.\pipe\discord-ipc-0..9.
    /// Zero external NuGet dependencies.
    /// </summary>
    public sealed class DyadDiscordRpc : IDisposable
    {
        private const int OpHandshake = 0;
        private const int OpFrame = 1;
        private const int OpClose = 2;
        private const int OpPing = 3;
        private const int OpPong = 4;

        private static readonly Lazy<DyadDiscordRpc> s_instance =
            new Lazy<DyadDiscordRpc>(() => new DyadDiscordRpc(), LazyThreadSafetyMode.ExecutionAndPublication);

        private readonly SemaphoreSlim _ioLock = new SemaphoreSlim(1, 1);
        private NamedPipeClientStream _pipe;
        private string _clientId = string.Empty;
        private DateTime _nextRetryUtc = DateTime.MinValue;
        private int _backoffSeconds = 2;
        private int _disposed;

        public static DyadDiscordRpc Instance => s_instance.Value;

        public static void DisposeIfCreated()
        {
            if (s_instance.IsValueCreated)
            {
                s_instance.Value.Dispose();
            }
        }

        private bool IsDisposed => Volatile.Read(ref _disposed) != 0;

        public bool IsConnected => _pipe != null && _pipe.IsConnected;

        public async Task<bool> ConnectAsync(string clientId)
        {
            if (IsDisposed || string.IsNullOrWhiteSpace(clientId))
            {
                return false;
            }

            await _ioLock.WaitAsync().ConfigureAwait(false);
            try
            {
                _clientId = clientId.Trim();
                return await ConnectLockedAsync().ConfigureAwait(false);
            }
            finally
            {
                _ioLock.Release();
            }
        }

        public async Task<bool> SetActivityAsync(
            string details,
            string state,
            string largeImageKey = "",
            string largeImageText = "",
            string smallImageKey = "",
            string smallImageText = "",
            double startTimestampSec = 0,
            double endTimestampSec = 0)
        {
            if (IsDisposed)
            {
                return false;
            }

            await _ioLock.WaitAsync().ConfigureAwait(false);
            try
            {
                if (!await EnsureConnectedLockedAsync().ConfigureAwait(false))
                {
                    return false;
                }

                var activity = new Dictionary<string, object>();
                if (!string.IsNullOrWhiteSpace(details))
                {
                    activity["details"] = Truncate(details, 128);
                }

                if (!string.IsNullOrWhiteSpace(state))
                {
                    activity["state"] = Truncate(state, 128);
                }

                var timestamps = new Dictionary<string, long>();
                if (startTimestampSec > 0)
                {
                    timestamps["start"] = (long)Math.Floor(startTimestampSec);
                }

                if (endTimestampSec > 0)
                {
                    timestamps["end"] = (long)Math.Floor(endTimestampSec);
                }

                if (timestamps.Count > 0)
                {
                    activity["timestamps"] = timestamps;
                }

                var assets = new Dictionary<string, string>();
                if (!string.IsNullOrWhiteSpace(largeImageKey))
                {
                    assets["large_image"] = largeImageKey;
                }

                if (!string.IsNullOrWhiteSpace(largeImageText))
                {
                    assets["large_text"] = Truncate(largeImageText, 128);
                }

                if (!string.IsNullOrWhiteSpace(smallImageKey))
                {
                    assets["small_image"] = smallImageKey;
                }

                if (!string.IsNullOrWhiteSpace(smallImageText))
                {
                    assets["small_text"] = Truncate(smallImageText, 128);
                }

                if (assets.Count > 0)
                {
                    activity["assets"] = assets;
                }

                var frame = new
                {
                    cmd = "SET_ACTIVITY",
                    args = new
                    {
                        pid = Environment.ProcessId,
                        activity
                    },
                    nonce = Guid.NewGuid().ToString("N")
                };

                return await SendAndDrainLockedAsync(OpFrame, JsonSerializer.Serialize(frame)).ConfigureAwait(false);
            }
            finally
            {
                _ioLock.Release();
            }
        }

        public async Task<bool> ClearActivityAsync()
        {
            if (IsDisposed || !IsConnected)
            {
                return false;
            }

            await _ioLock.WaitAsync().ConfigureAwait(false);
            try
            {
                if (!IsConnected)
                {
                    return false;
                }

                var frame = new
                {
                    cmd = "SET_ACTIVITY",
                    args = new
                    {
                        pid = Environment.ProcessId
                    },
                    nonce = Guid.NewGuid().ToString("N")
                };

                return await SendAndDrainLockedAsync(OpFrame, JsonSerializer.Serialize(frame)).ConfigureAwait(false);
            }
            finally
            {
                _ioLock.Release();
            }
        }

        public void Disconnect()
        {
            if (IsDisposed)
            {
                DisconnectLocked();
                return;
            }

            if (_ioLock.Wait(0))
            {
                try
                {
                    DisconnectLocked();
                }
                finally
                {
                    try { _ioLock.Release(); } catch (ObjectDisposedException) { }
                }
            }
            else
            {
                // Close the active pipe without blocking the caller (e.g. UI thread shutdown).
                DisconnectLocked();
            }
        }

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _disposed, 1) != 0)
            {
                return;
            }

            // Close pipe immediately without blocking on _ioLock (which an in-flight pipe connect/read may hold).
            DisconnectLocked();
            if (_ioLock.Wait(0))
            {
                try
                {
                    _ioLock.Dispose();
                }
                catch
                {
                }
            }
        }

        private async Task<bool> EnsureConnectedLockedAsync()
        {
            if (IsConnected)
            {
                return true;
            }

            if (string.IsNullOrWhiteSpace(_clientId) || DateTime.UtcNow < _nextRetryUtc)
            {
                return false;
            }

            return await ConnectLockedAsync().ConfigureAwait(false);
        }

        private async Task<bool> ConnectLockedAsync()
        {
            DisconnectLocked();

            for (int i = 0; i <= 9; i++)
            {
                NamedPipeClientStream candidate = null;
                try
                {
                    candidate = new NamedPipeClientStream(".", $"discord-ipc-{i}", PipeDirection.InOut, PipeOptions.Asynchronous);
                    using var cts = new CancellationTokenSource(250);
                    await candidate.ConnectAsync(cts.Token).ConfigureAwait(false);

                    _pipe = candidate;
                    candidate = null;

                    string handshake = JsonSerializer.Serialize(new { v = 1, client_id = _clientId });
                    bool ok = await SendAndDrainLockedAsync(OpHandshake, handshake).ConfigureAwait(false);
                    if (ok)
                    {
                        _backoffSeconds = 2;
                        _nextRetryUtc = DateTime.MinValue;
                        DyadLogger.Info($"Connected to Discord IPC pipe {i}.", nameof(DyadDiscordRpc));
                        return true;
                    }

                    DisconnectLocked();
                }
                catch
                {
                    candidate?.Dispose();
                }
            }

            _nextRetryUtc = DateTime.UtcNow.AddSeconds(_backoffSeconds);
            _backoffSeconds = Math.Min(_backoffSeconds * 2, 60);
            return false;
        }

        private async Task<bool> SendAndDrainLockedAsync(int opcode, string jsonPayload)
        {
            if (_pipe == null || !_pipe.IsConnected)
            {
                return false;
            }

            try
            {
                byte[] body = Encoding.UTF8.GetBytes(jsonPayload);
                byte[] packet = new byte[8 + body.Length];
                BinaryPrimitives.WriteInt32LittleEndian(packet.AsSpan(0, 4), opcode);
                BinaryPrimitives.WriteInt32LittleEndian(packet.AsSpan(4, 4), body.Length);
                Buffer.BlockCopy(body, 0, packet, 8, body.Length);

                using var writeCts = new CancellationTokenSource(1000);
                await _pipe.WriteAsync(packet, 0, packet.Length, writeCts.Token).ConfigureAwait(false);
                await _pipe.FlushAsync(writeCts.Token).ConfigureAwait(false);

                // Read response header without blocking indefinitely.
                using var readCts = new CancellationTokenSource(1000);
                byte[] header = new byte[8];
                if (!await ReadExactAsync(_pipe, header, readCts.Token).ConfigureAwait(false))
                {
                    DisconnectLocked();
                    return false;
                }

                int respOp = BinaryPrimitives.ReadInt32LittleEndian(header.AsSpan(0, 4));
                int respLen = BinaryPrimitives.ReadInt32LittleEndian(header.AsSpan(4, 4));
                if (respLen < 0 || respLen > 1024 * 1024)
                {
                    DisconnectLocked();
                    return false;
                }

                byte[] respBuf = new byte[respLen];
                if (respLen > 0 && !await ReadExactAsync(_pipe, respBuf, readCts.Token).ConfigureAwait(false))
                {
                    DisconnectLocked();
                    return false;
                }

                if (respOp == OpClose)
                {
                    DisconnectLocked();
                    return false;
                }

                if (respOp == OpPing)
                {
                    byte[] pong = new byte[8 + respLen];
                    BinaryPrimitives.WriteInt32LittleEndian(pong.AsSpan(0, 4), OpPong);
                    BinaryPrimitives.WriteInt32LittleEndian(pong.AsSpan(4, 4), respLen);
                    if (respLen > 0)
                    {
                        Buffer.BlockCopy(respBuf, 0, pong, 8, respLen);
                    }
                    await _pipe.WriteAsync(pong, 0, pong.Length, writeCts.Token).ConfigureAwait(false);
                }

                return true;
            }
            catch
            {
                DisconnectLocked();
                _nextRetryUtc = DateTime.UtcNow.AddSeconds(_backoffSeconds);
                _backoffSeconds = Math.Min(_backoffSeconds * 2, 60);
                return false;
            }
        }

        private static async Task<bool> ReadExactAsync(Stream stream, byte[] buffer, CancellationToken ct)
        {
            int offset = 0;
            while (offset < buffer.Length)
            {
                int read = await stream.ReadAsync(buffer, offset, buffer.Length - offset, ct).ConfigureAwait(false);
                if (read <= 0)
                {
                    return false;
                }
                offset += read;
            }
            return true;
        }

        private void DisconnectLocked()
        {
            NamedPipeClientStream pipe = Interlocked.Exchange(ref _pipe, null);
            if (pipe != null)
            {
                try
                {
                    pipe.Dispose();
                }
                catch
                {
                }
            }
        }

        private static string Truncate(string value, int maxLen)
        {
            if (string.IsNullOrEmpty(value) || value.Length <= maxLen)
            {
                return value ?? string.Empty;
            }
            return value.Substring(0, maxLen);
        }
    }
}
