using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace Dyad.Native
{
    [StructLayout(LayoutKind.Sequential)]
    internal struct DyadByteBuf
    {
        public IntPtr Ptr;
        public nuint Len;
        public nuint Cap;
    }

    internal static class DyadNativePInvoke
    {
        private const string DllName = "dyad_core.dll";

        // -------------------------------------------------------------------
        // Memory & diagnostics
        // -------------------------------------------------------------------
        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_version();

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_last_error();

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern void dyad_free_string(IntPtr ptr);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern void dyad_free_bytes(DyadByteBuf buf);

        // -------------------------------------------------------------------
        // Audio engine
        // -------------------------------------------------------------------
        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_audio_create();

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern void dyad_audio_destroy(IntPtr engine);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_play(
            IntPtr engine,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string filePath,
            double replayGainMultiplier);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_start_paused(
            IntPtr engine,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string filePath,
            double startSeconds,
            double replayGainMultiplier);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_pause(IntPtr engine);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_resume(IntPtr engine);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_stop(IntPtr engine);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_seek(IntPtr engine, double seconds);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_set_volume(
            IntPtr engine,
            double volume,
            double replayGainMultiplier);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_set_mute(IntPtr engine, int muted);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_set_playback_rate(IntPtr engine, double rate);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_set_transition_mode(
            IntPtr engine,
            int mode,
            double crossfadeSeconds);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_preload_next(
            IntPtr engine,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string filePath,
            double replayGainMultiplier);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_clear_preloaded(IntPtr engine);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_set_eq_enabled(IntPtr engine, int enabled);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_set_eq_gains(
            IntPtr engine,
            float[] gainsPtr,
            nuint gainsLen);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_audio_get_devices_json(IntPtr engine);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_set_output_device(
            IntPtr engine,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string deviceId);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_audio_get_status_json(IntPtr engine);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_audio_get_spectrum(
            IntPtr engine,
            byte[] outBuf,
            nuint outLen);

        // -------------------------------------------------------------------
        // SQLite database
        // -------------------------------------------------------------------
        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_db_create();

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern void dyad_db_destroy(IntPtr db);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_db_open(
            IntPtr db,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string dbPath);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_db_close(IntPtr db);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_db_exec(
            IntPtr db,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string sql);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_db_run_json(
            IntPtr db,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string sql,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string paramsJson);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_db_query_all_json(
            IntPtr db,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string sql,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string paramsJson);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_db_query_get_json(
            IntPtr db,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string sql,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string paramsJson);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_db_begin_tx(IntPtr db);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_db_commit_tx(IntPtr db);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_db_rollback_tx(IntPtr db);

        // -------------------------------------------------------------------
        // Audio metadata
        // -------------------------------------------------------------------
        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_meta_read_json(
            [MarshalAs(UnmanagedType.LPUTF8Str)] string filePath,
            int skipPicture);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern DyadByteBuf dyad_meta_read_picture(
            [MarshalAs(UnmanagedType.LPUTF8Str)] string filePath);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_meta_write_json(
            [MarshalAs(UnmanagedType.LPUTF8Str)] string filePath,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string patchJson,
            int pictureMode,
            byte[] picPtr,
            nuint picLen);

        // -------------------------------------------------------------------
        // Image processing
        // -------------------------------------------------------------------
        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_image_resize_bytes_to_jpeg_file(
            byte[] inputPtr,
            nuint inputLen,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string destPath,
            uint maxDimension,
            byte quality);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_image_resize_file_to_jpeg_file(
            [MarshalAs(UnmanagedType.LPUTF8Str)] string srcPath,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string destPath,
            uint maxDimension,
            byte quality);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_image_extract_accent_color(
            [MarshalAs(UnmanagedType.LPUTF8Str)] string imagePath);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_image_extract_accent_color_bytes(
            byte[] inputPtr,
            nuint inputLen);

        // -------------------------------------------------------------------
        // LAN / Tailscale library sync server
        // -------------------------------------------------------------------
        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_sync_server_start(
            [MarshalAs(UnmanagedType.LPUTF8Str)] string dbPath,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string cacheDir,
            ushort port,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string pin);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern int dyad_sync_server_stop();

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr dyad_sync_server_status_json();

        // -------------------------------------------------------------------
        // Safe marshaling helpers
        // -------------------------------------------------------------------
        internal static string TakeRustString(IntPtr ptr)
        {
            if (ptr == IntPtr.Zero)
            {
                return null;
            }
            try
            {
                return Marshal.PtrToStringUTF8(ptr) ?? string.Empty;
            }
            finally
            {
                dyad_free_string(ptr);
            }
        }

        internal static byte[] TakeRustBytes(DyadByteBuf buf)
        {
            if (buf.Ptr == IntPtr.Zero || buf.Len == 0)
            {
                if (buf.Ptr != IntPtr.Zero)
                {
                    dyad_free_bytes(buf);
                }
                return null;
            }
            try
            {
                int len = checked((int)buf.Len);
                byte[] copy = new byte[len];
                Marshal.Copy(buf.Ptr, copy, 0, len);
                return copy;
            }
            finally
            {
                dyad_free_bytes(buf);
            }
        }

        internal static string ReadLastError()
        {
            return TakeRustString(dyad_last_error()) ?? "Unknown native error";
        }

        internal static void CheckStatus(int rc, string operation)
        {
            if (rc != 0)
            {
                throw new InvalidOperationException($"{operation} failed (code {rc}): {ReadLastError()}");
            }
        }

        internal static string RequireString(IntPtr ptr, string operation)
        {
            string value = TakeRustString(ptr);
            if (value == null)
            {
                throw new InvalidOperationException($"{operation} failed: {ReadLastError()}");
            }
            return value;
        }
    }

    /// <summary>
    /// Diagnostics entry points for the native Rust dyad_core.dll library.
    /// </summary>
    public static class DyadCoreNative
    {
        public static string GetVersion()
        {
            return DyadNativePInvoke.RequireString(
                DyadNativePInvoke.dyad_version(),
                nameof(GetVersion));
        }

        public static string GetLastError()
        {
            return DyadNativePInvoke.ReadLastError();
        }

        public static void SyncServerStart(string dbPath, string cacheDir, int port = 41820, string pin = "")
        {
            if (port < 0 || port > ushort.MaxValue)
            {
                throw new ArgumentOutOfRangeException(nameof(port), "Port must be between 0 and 65535.");
            }
            int rc = DyadNativePInvoke.dyad_sync_server_start(
                dbPath ?? string.Empty,
                cacheDir ?? string.Empty,
                (ushort)port,
                pin ?? string.Empty);
            DyadNativePInvoke.CheckStatus(rc, nameof(SyncServerStart));
        }

        public static void SyncServerStop()
        {
            int rc = DyadNativePInvoke.dyad_sync_server_stop();
            DyadNativePInvoke.CheckStatus(rc, nameof(SyncServerStop));
        }

        public static string SyncServerStatusJson()
        {
            return DyadNativePInvoke.RequireString(
                DyadNativePInvoke.dyad_sync_server_status_json(),
                nameof(SyncServerStatusJson));
        }
    }

    /// <summary>
    /// JS-friendly bridge wrapping the Rust Symphonia + Opus + CPAL audio engine.
    /// </summary>
    public sealed class DyadAudioBridge : IDisposable
    {
        private static readonly Lazy<DyadAudioBridge> s_instance =
            new Lazy<DyadAudioBridge>(() => new DyadAudioBridge(), LazyThreadSafetyMode.ExecutionAndPublication);

        public static DyadAudioBridge Instance => s_instance.Value;

        public static void DisposeIfCreated()
        {
            if (s_instance.IsValueCreated)
            {
                s_instance.Value.Dispose();
            }
        }

        private IntPtr _handle;
        private readonly object _sync = new object();

        public DyadAudioBridge()
        {
            _handle = DyadNativePInvoke.dyad_audio_create();
            if (_handle == IntPtr.Zero)
            {
                throw new InvalidOperationException(
                    $"Failed to initialize DyadAudioBridge: {DyadNativePInvoke.ReadLastError()}");
            }
        }

        private IntPtr RequireHandle()
        {
            IntPtr h = _handle;
            if (h == IntPtr.Zero)
            {
                throw new ObjectDisposedException(nameof(DyadAudioBridge));
            }
            return h;
        }

        public void Play(string filePath, double replayGainMultiplier = 1.0)
        {
            lock (_sync)
            {
                int rc = DyadNativePInvoke.dyad_audio_play(
                    RequireHandle(),
                    filePath ?? string.Empty,
                    replayGainMultiplier);
                DyadNativePInvoke.CheckStatus(rc, nameof(Play));
            }
        }

        public Task PlayAsync(string filePath, double replayGainMultiplier = 1.0)
        {
            return Task.Run(() => Play(filePath, replayGainMultiplier));
        }

        public void StartPaused(string filePath, double startSeconds, double replayGainMultiplier = 1.0)
        {
            lock (_sync)
            {
                int rc = DyadNativePInvoke.dyad_audio_start_paused(
                    RequireHandle(),
                    filePath ?? string.Empty,
                    startSeconds,
                    replayGainMultiplier);
                DyadNativePInvoke.CheckStatus(rc, nameof(StartPaused));
            }
        }

        public Task StartPausedAsync(string filePath, double startSeconds, double replayGainMultiplier = 1.0)
        {
            return Task.Run(() => StartPaused(filePath, startSeconds, replayGainMultiplier));
        }

        public void Pause()
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_pause(RequireHandle()),
                    nameof(Pause));
            }
        }

        public void Resume()
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_resume(RequireHandle()),
                    nameof(Resume));
            }
        }

        public Task ResumeAsync()
        {
            return Task.Run(Resume);
        }

        public void Stop()
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_stop(RequireHandle()),
                    nameof(Stop));
            }
        }

        public void Seek(double seconds)
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_seek(RequireHandle(), seconds),
                    nameof(Seek));
            }
        }

        public Task SeekAsync(double seconds)
        {
            return Task.Run(() => Seek(seconds));
        }

        public void SetVolume(double volume, double replayGainMultiplier = -1.0)
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_set_volume(RequireHandle(), volume, replayGainMultiplier),
                    nameof(SetVolume));
            }
        }

        public void SetMute(bool muted)
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_set_mute(RequireHandle(), muted ? 1 : 0),
                    nameof(SetMute));
            }
        }

        public void SetPlaybackRate(double rate)
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_set_playback_rate(RequireHandle(), rate),
                    nameof(SetPlaybackRate));
            }
        }

        public void SetTransitionMode(int mode, double crossfadeSeconds)
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_set_transition_mode(RequireHandle(), mode, crossfadeSeconds),
                    nameof(SetTransitionMode));
            }
        }

        public void SetTransitionModeName(string mode, double crossfadeSeconds)
        {
            int code = mode?.ToLowerInvariant() switch
            {
                "gapless" => 1,
                "crossfade" => 2,
                _ => 0,
            };
            SetTransitionMode(code, crossfadeSeconds);
        }

        public void PreloadNext(string filePath, double replayGainMultiplier = 1.0)
        {
            lock (_sync)
            {
                int rc = DyadNativePInvoke.dyad_audio_preload_next(
                    RequireHandle(),
                    filePath ?? string.Empty,
                    replayGainMultiplier);
                DyadNativePInvoke.CheckStatus(rc, nameof(PreloadNext));
            }
        }

        public Task PreloadNextAsync(string filePath, double replayGainMultiplier = 1.0)
        {
            return Task.Run(() => PreloadNext(filePath, replayGainMultiplier));
        }

        public void ClearPreloaded()
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_clear_preloaded(RequireHandle()),
                    nameof(ClearPreloaded));
            }
        }

        public void SetEqualizerEnabled(bool enabled)
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_set_eq_enabled(RequireHandle(), enabled ? 1 : 0),
                    nameof(SetEqualizerEnabled));
            }
        }

        public void SetEqualizerGains(double[] gainsDb)
        {
            float[] floats = new float[10];
            if (gainsDb != null)
            {
                int n = Math.Min(10, gainsDb.Length);
                for (int i = 0; i < n; i++)
                {
                    floats[i] = (float)gainsDb[i];
                }
            }
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_set_eq_gains(RequireHandle(), floats, (nuint)floats.Length),
                    nameof(SetEqualizerGains));
            }
        }

        public string GetDevicesJson()
        {
            lock (_sync)
            {
                return DyadNativePInvoke.RequireString(
                    DyadNativePInvoke.dyad_audio_get_devices_json(RequireHandle()),
                    nameof(GetDevicesJson));
            }
        }

        public Task<string> GetDevicesJsonAsync()
        {
            return Task.Run(GetDevicesJson);
        }

        public void SetOutputDevice(string deviceId)
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_set_output_device(RequireHandle(), deviceId ?? string.Empty),
                    nameof(SetOutputDevice));
            }
        }

        public Task SetOutputDeviceAsync(string deviceId)
        {
            return Task.Run(() => SetOutputDevice(deviceId));
        }

        public string GetStatusJson()
        {
            lock (_sync)
            {
                return DyadNativePInvoke.RequireString(
                    DyadNativePInvoke.dyad_audio_get_status_json(RequireHandle()),
                    nameof(GetStatusJson));
            }
        }

        /// <summary>
        /// Returns 128 FFT magnitude byte bins (0..255). NativeScript DotNetBridge marshals byte[] directly to JS Uint8Array.
        /// </summary>
        public byte[] GetSpectrum(int length = 128)
        {
            int count = Math.Clamp(length, 1, 128);
            byte[] buf = new byte[count];
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_audio_get_spectrum(RequireHandle(), buf, (nuint)buf.Length),
                    nameof(GetSpectrum));
            }
            return buf;
        }

        public void Dispose()
        {
            lock (_sync)
            {
                if (_handle != IntPtr.Zero)
                {
                    DyadNativePInvoke.dyad_audio_destroy(_handle);
                    _handle = IntPtr.Zero;
                }
            }
            GC.SuppressFinalize(this);
        }

        ~DyadAudioBridge()
        {
            IntPtr h = Interlocked.Exchange(ref _handle, IntPtr.Zero);
            if (h != IntPtr.Zero)
            {
                DyadNativePInvoke.dyad_audio_destroy(h);
            }
        }
    }

    /// <summary>
    /// JS-friendly bridge wrapping the bundled Rust SQLite engine (rusqlite).
    /// </summary>
    public sealed class DyadDatabaseBridge : IDisposable
    {
        private static readonly Lazy<DyadDatabaseBridge> s_instance =
            new Lazy<DyadDatabaseBridge>(() => new DyadDatabaseBridge(), LazyThreadSafetyMode.ExecutionAndPublication);

        public static DyadDatabaseBridge Instance => s_instance.Value;

        public static void DisposeIfCreated()
        {
            if (s_instance.IsValueCreated)
            {
                s_instance.Value.Dispose();
            }
        }

        private IntPtr _handle;
        private readonly object _sync = new object();

        public DyadDatabaseBridge()
        {
            _handle = DyadNativePInvoke.dyad_db_create();
            if (_handle == IntPtr.Zero)
            {
                throw new InvalidOperationException("Failed to create DyadDatabaseBridge handle.");
            }
        }

        private IntPtr RequireHandle()
        {
            IntPtr h = _handle;
            if (h == IntPtr.Zero)
            {
                throw new ObjectDisposedException(nameof(DyadDatabaseBridge));
            }
            return h;
        }

        public void Open(string dbPath)
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_db_open(RequireHandle(), dbPath ?? string.Empty),
                    nameof(Open));
            }
        }

        public void Close()
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_db_close(RequireHandle()),
                    nameof(Close));
            }
        }

        public void Exec(string sql)
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_db_exec(RequireHandle(), sql ?? string.Empty),
                    nameof(Exec));
            }
        }

        public Task ExecAsync(string sql)
        {
            return Task.Run(() => Exec(sql));
        }

        public string RunJson(string sql, string paramsJson = null)
        {
            lock (_sync)
            {
                return DyadNativePInvoke.RequireString(
                    DyadNativePInvoke.dyad_db_run_json(RequireHandle(), sql ?? string.Empty, paramsJson),
                    nameof(RunJson));
            }
        }

        public Task<string> RunJsonAsync(string sql, string paramsJson = null)
        {
            return Task.Run(() => RunJson(sql, paramsJson));
        }

        public string QueryAllJson(string sql, string paramsJson = null)
        {
            lock (_sync)
            {
                return DyadNativePInvoke.RequireString(
                    DyadNativePInvoke.dyad_db_query_all_json(RequireHandle(), sql ?? string.Empty, paramsJson),
                    nameof(QueryAllJson));
            }
        }

        public Task<string> QueryAllJsonAsync(string sql, string paramsJson = null)
        {
            return Task.Run(() => QueryAllJson(sql, paramsJson));
        }

        public string QueryGetJson(string sql, string paramsJson = null)
        {
            lock (_sync)
            {
                return DyadNativePInvoke.RequireString(
                    DyadNativePInvoke.dyad_db_query_get_json(RequireHandle(), sql ?? string.Empty, paramsJson),
                    nameof(QueryGetJson));
            }
        }

        public Task<string> QueryGetJsonAsync(string sql, string paramsJson = null)
        {
            return Task.Run(() => QueryGetJson(sql, paramsJson));
        }

        public void BeginTx()
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_db_begin_tx(RequireHandle()),
                    nameof(BeginTx));
            }
        }

        public void CommitTx()
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_db_commit_tx(RequireHandle()),
                    nameof(CommitTx));
            }
        }

        public void RollbackTx()
        {
            lock (_sync)
            {
                DyadNativePInvoke.CheckStatus(
                    DyadNativePInvoke.dyad_db_rollback_tx(RequireHandle()),
                    nameof(RollbackTx));
            }
        }

        public void Dispose()
        {
            lock (_sync)
            {
                if (_handle != IntPtr.Zero)
                {
                    DyadNativePInvoke.dyad_db_destroy(_handle);
                    _handle = IntPtr.Zero;
                }
            }
            GC.SuppressFinalize(this);
        }

        ~DyadDatabaseBridge()
        {
            IntPtr h = Interlocked.Exchange(ref _handle, IntPtr.Zero);
            if (h != IntPtr.Zero)
            {
                DyadNativePInvoke.dyad_db_destroy(h);
            }
        }
    }

    /// <summary>
    /// JS-friendly bridge wrapping the Rust Lofty metadata reader/writer.
    /// </summary>
    public static class DyadMetadataBridge
    {
        public static string ReadJson(string filePath, bool skipPicture = false)
        {
            return DyadNativePInvoke.RequireString(
                DyadNativePInvoke.dyad_meta_read_json(filePath ?? string.Empty, skipPicture ? 1 : 0),
                nameof(ReadJson));
        }

        public static Task<string> ReadJsonAsync(string filePath, bool skipPicture = false)
        {
            return Task.Run(() => ReadJson(filePath, skipPicture));
        }

        /// <summary>
        /// Returns embedded front-cover bytes as byte[] (JS Uint8Array), or null if no artwork is embedded.
        /// </summary>
        public static byte[] ReadPicture(string filePath)
        {
            DyadByteBuf buf = DyadNativePInvoke.dyad_meta_read_picture(filePath ?? string.Empty);
            return DyadNativePInvoke.TakeRustBytes(buf);
        }

        public static Task<byte[]> ReadPictureAsync(string filePath)
        {
            return Task.Run(() => ReadPicture(filePath));
        }

        /// <summary>
        /// pictureMode: 0 = unchanged (or use patchJson.pictureBase64), 1 = set from pictureBytes, 2 = remove cover.
        /// </summary>
        public static void WriteJson(
            string filePath,
            string patchJson,
            int pictureMode = 0,
            byte[] pictureBytes = null)
        {
            nuint len = pictureBytes != null ? (nuint)pictureBytes.Length : 0;
            int rc = DyadNativePInvoke.dyad_meta_write_json(
                filePath ?? string.Empty,
                patchJson ?? "{}",
                pictureMode,
                pictureBytes,
                len);
            DyadNativePInvoke.CheckStatus(rc, nameof(WriteJson));
        }

        public static Task WriteJsonAsync(
            string filePath,
            string patchJson,
            int pictureMode = 0,
            byte[] pictureBytes = null)
        {
            return Task.Run(() => WriteJson(filePath, patchJson, pictureMode, pictureBytes));
        }
    }

    /// <summary>
    /// JS-friendly bridge wrapping the Rust image resizer and vibrant accent color extractor.
    /// </summary>
    public static class DyadImageBridge
    {
        public static void ResizeBytesToJpegFile(
            byte[] inputBytes,
            string destPath,
            int maxDimension = 360,
            int quality = 80)
        {
            if (inputBytes == null || inputBytes.Length == 0)
            {
                throw new ArgumentException("Input image bytes cannot be empty.", nameof(inputBytes));
            }
            int rc = DyadNativePInvoke.dyad_image_resize_bytes_to_jpeg_file(
                inputBytes,
                (nuint)inputBytes.Length,
                destPath ?? string.Empty,
                (uint)Math.Max(1, maxDimension),
                (byte)Math.Clamp(quality, 1, 100));
            DyadNativePInvoke.CheckStatus(rc, nameof(ResizeBytesToJpegFile));
        }

        public static Task ResizeBytesToJpegFileAsync(
            byte[] inputBytes,
            string destPath,
            int maxDimension = 360,
            int quality = 80)
        {
            return Task.Run(() => ResizeBytesToJpegFile(inputBytes, destPath, maxDimension, quality));
        }

        public static void ResizeFileToJpegFile(
            string srcPath,
            string destPath,
            int maxDimension = 360,
            int quality = 80)
        {
            int rc = DyadNativePInvoke.dyad_image_resize_file_to_jpeg_file(
                srcPath ?? string.Empty,
                destPath ?? string.Empty,
                (uint)Math.Max(1, maxDimension),
                (byte)Math.Clamp(quality, 1, 100));
            DyadNativePInvoke.CheckStatus(rc, nameof(ResizeFileToJpegFile));
        }

        public static Task ResizeFileToJpegFileAsync(
            string srcPath,
            string destPath,
            int maxDimension = 360,
            int quality = 80)
        {
            return Task.Run(() => ResizeFileToJpegFile(srcPath, destPath, maxDimension, quality));
        }

        public static string ExtractAccentColor(string imagePath)
        {
            return DyadNativePInvoke.RequireString(
                DyadNativePInvoke.dyad_image_extract_accent_color(imagePath ?? string.Empty),
                nameof(ExtractAccentColor));
        }

        public static Task<string> ExtractAccentColorAsync(string imagePath)
        {
            return Task.Run(() => ExtractAccentColor(imagePath));
        }

        public static string ExtractAccentColorBytes(byte[] inputBytes)
        {
            if (inputBytes == null || inputBytes.Length == 0)
            {
                return string.Empty;
            }
            return DyadNativePInvoke.RequireString(
                DyadNativePInvoke.dyad_image_extract_accent_color_bytes(inputBytes, (nuint)inputBytes.Length),
                nameof(ExtractAccentColorBytes));
        }

        public static Task<string> ExtractAccentColorBytesAsync(byte[] inputBytes)
        {
            return Task.Run(() => ExtractAccentColorBytes(inputBytes));
        }
    }
}
