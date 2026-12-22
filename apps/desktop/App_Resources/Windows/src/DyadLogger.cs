using System;
using System.Diagnostics;
using System.IO;
using System.Text;

namespace Dyad.Native
{
    /// <summary>
    /// Thread-safe rolling file logger writing to &lt;userData&gt;\logs\Dyad.log.
    /// </summary>
    public static class DyadLogger
    {
        private const long MaxLogBytes = 5 * 1024 * 1024; // 5 MiB
        private static readonly object Sync = new object();
        private static string _logFilePath;

        public static string GetLogFilePath()
        {
            if (!string.IsNullOrEmpty(_logFilePath))
            {
                return _logFilePath;
            }

            string logsDir = DyadFileSystem.GetLogsDir();
            Directory.CreateDirectory(logsDir);
            _logFilePath = Path.Combine(logsDir, "Dyad.log");
            return _logFilePath;
        }

        public static void Log(string level, string message, string caller = "")
        {
            string normalizedLevel = string.IsNullOrWhiteSpace(level) ? "INFO" : level.Trim().ToUpperInvariant();
            string callerSegment = string.IsNullOrWhiteSpace(caller) ? string.Empty : $" [{caller}]";
            string line = $"{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff} [{normalizedLevel}]{callerSegment} {message}";

            Debug.WriteLine(line);

            lock (Sync)
            {
                try
                {
                    string path = GetLogFilePath();
                    RotateIfNeeded(path);
                    File.AppendAllText(path, line + Environment.NewLine, Encoding.UTF8);
                }
                catch
                {
                    // Never crash the app due to a logging I/O error.
                }
            }
        }

        public static void Info(string message, string caller = "") => Log("INFO", message, caller);

        public static void Warn(string message, string caller = "") => Log("WARN", message, caller);

        public static void Error(string message, string caller = "") => Log("ERROR", message, caller);

        public static void Flush()
        {
            // File.AppendAllText closes and flushes on every write; kept for interface parity.
        }

        private static void RotateIfNeeded(string path)
        {
            if (!File.Exists(path))
            {
                return;
            }

            var info = new FileInfo(path);
            if (info.Length < MaxLogBytes)
            {
                return;
            }

            string backupPath = Path.Combine(Path.GetDirectoryName(path) ?? string.Empty, "Dyad.old.log");
            try
            {
                if (File.Exists(backupPath))
                {
                    File.Delete(backupPath);
                }

                File.Move(path, backupPath);
            }
            catch
            {
                // Ignore rotation failure if backup is locked.
            }
        }
    }
}
