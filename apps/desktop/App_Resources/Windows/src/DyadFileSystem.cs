using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Windows.Storage.Pickers;
using WinRT.Interop;

namespace Dyad.Native
{
    /// <summary>
    /// Windows file system, standard directories, shell/recycle-bin operations, and native WinUI 3 file/folder pickers.
    /// All timestamps are returned as double (never raw .NET long ticks) to avoid JS BigInt marshaling issues.
    /// </summary>
    public static class DyadFileSystem
    {
        private static readonly DateTime UnixEpochUtc = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);

        #region Standard Directories

        public static string GetUserDataDir()
        {
            string selfTestOut = Environment.GetEnvironmentVariable("DYAD_SELFTEST_OUT");
            if (!string.IsNullOrWhiteSpace(selfTestOut))
            {
                string isolatedDir = Path.Combine(Path.GetFullPath(selfTestOut.Trim()), "_userdata");
                Directory.CreateDirectory(isolatedDir);
                return isolatedDir;
            }

            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            if (string.IsNullOrWhiteSpace(appData))
            {
                appData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            }

            string dir = Path.Combine(appData, "Dyad");
            Directory.CreateDirectory(dir);
            return dir;
        }

        public static string GetMusicDir()
        {
            string selfTestOut = Environment.GetEnvironmentVariable("DYAD_SELFTEST_OUT");
            if (!string.IsNullOrWhiteSpace(selfTestOut))
            {
                string isolatedMusic = Path.Combine(Path.GetFullPath(selfTestOut.Trim()), "_userdata", "Music");
                Directory.CreateDirectory(isolatedMusic);
                return isolatedMusic;
            }

            string music = Environment.GetFolderPath(Environment.SpecialFolder.MyMusic);
            if (string.IsNullOrWhiteSpace(music))
            {
                music = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Music");
            }

            return music;
        }

        public static string GetCacheDir()
        {
            string dir = Path.Combine(GetUserDataDir(), "Cache");
            Directory.CreateDirectory(dir);
            return dir;
        }

        public static string GetLogsDir()
        {
            string dir = Path.Combine(GetUserDataDir(), "logs");
            Directory.CreateDirectory(dir);
            return dir;
        }

        public static string GetAppBaseDir() => AppContext.BaseDirectory;

        #endregion

        #region Path Helpers

        public static string CombinePath(string[] parts)
        {
            if (parts == null || parts.Length == 0)
            {
                return string.Empty;
            }

            return Path.Combine(parts);
        }

        public static string GetDirectoryPath(string filePath) => Path.GetDirectoryName(filePath) ?? string.Empty;

        public static string GetFileName(string filePath) => Path.GetFileName(filePath) ?? string.Empty;

        public static string GetFileNameWithoutExtension(string filePath) => Path.GetFileNameWithoutExtension(filePath) ?? string.Empty;

        public static string GetFileExtension(string filePath) => Path.GetExtension(filePath) ?? string.Empty;

        public static bool IsAbsolutePath(string path) => !string.IsNullOrEmpty(path) && Path.IsPathRooted(path);

        public static string ResolvePath(string path) => string.IsNullOrWhiteSpace(path) ? string.Empty : Path.GetFullPath(path);

        public static string GetRelativePath(string relativeTo, string path) => Path.GetRelativePath(relativeTo, path);

        #endregion

        #region Exists, Stat, Directory Enumeration

        public static bool Exists(string path)
        {
            if (string.IsNullOrWhiteSpace(path))
            {
                return false;
            }

            return File.Exists(path) || Directory.Exists(path);
        }

        public static Task<bool> ExistsAsync(string path) => Task.Run(() => Exists(path));

        public static string StatJson(string path)
        {
            if (string.IsNullOrWhiteSpace(path))
            {
                return JsonSerializer.Serialize(new { exists = false });
            }

            bool isFile = File.Exists(path);
            bool isDir = !isFile && Directory.Exists(path);
            if (!isFile && !isDir)
            {
                return JsonSerializer.Serialize(new { exists = false });
            }

            FileSystemInfo info = isFile ? (FileSystemInfo)new FileInfo(path) : new DirectoryInfo(path);
            double size = isFile ? (double)((FileInfo)info).Length : 0d;
            double mtimeMs = (info.LastWriteTimeUtc - UnixEpochUtc).TotalMilliseconds;
            double ctimeMs = (info.CreationTimeUtc - UnixEpochUtc).TotalMilliseconds;
            double modifiedTicks = (double)info.LastWriteTimeUtc.Ticks;
            double createdTicks = (double)info.CreationTimeUtc.Ticks;

            return JsonSerializer.Serialize(new
            {
                exists = true,
                size,
                mtimeMs,
                ctimeMs,
                modifiedTicks,
                createdTicks,
                isFile,
                isDirectory = isDir
            });
        }

        public static void EnsureDir(string dirPath)
        {
            if (!string.IsNullOrWhiteSpace(dirPath))
            {
                Directory.CreateDirectory(dirPath);
            }
        }

        public static Task EnsureDirAsync(string dirPath) => Task.Run(() => EnsureDir(dirPath));

        public static string[] GetFilesInDirectory(string dirPath, bool continueOnError = true)
        {
            if (string.IsNullOrWhiteSpace(dirPath) || !Directory.Exists(dirPath))
            {
                return Array.Empty<string>();
            }

            try
            {
                var opts = new EnumerationOptions
                {
                    IgnoreInaccessible = continueOnError,
                    RecurseSubdirectories = false,
                    AttributesToSkip = FileAttributes.System
                };
                return Directory.EnumerateFiles(dirPath, "*", opts).ToArray();
            }
            catch
            {
                if (continueOnError)
                {
                    return Array.Empty<string>();
                }
                throw;
            }
        }

        public static Task<string> GetFilesInDirectoryJsonAsync(string dirPath, bool continueOnError = true)
        {
            return Task.Run(() =>
            {
                var files = new List<string>();
                var errors = new List<string>();
                try
                {
                    if (Directory.Exists(dirPath))
                    {
                        var opts = new EnumerationOptions
                        {
                            IgnoreInaccessible = continueOnError,
                            RecurseSubdirectories = false
                        };
                        files.AddRange(Directory.EnumerateFiles(dirPath, "*", opts));
                    }
                }
                catch (Exception ex)
                {
                    if (!continueOnError)
                    {
                        throw;
                    }
                    errors.Add(ex.Message);
                }

                return JsonSerializer.Serialize(new { files, errors });
            });
        }

        public static Task<string> GetDirectoriesInDirectoryJsonAsync(string dirPath, bool continueOnError = true)
        {
            return Task.Run(() =>
            {
                var directories = new List<string>();
                var errors = new List<string>();
                try
                {
                    if (Directory.Exists(dirPath))
                    {
                        var opts = new EnumerationOptions
                        {
                            IgnoreInaccessible = continueOnError,
                            RecurseSubdirectories = false
                        };
                        directories.AddRange(Directory.EnumerateDirectories(dirPath, "*", opts));
                    }
                }
                catch (Exception ex)
                {
                    if (!continueOnError)
                    {
                        throw;
                    }
                    errors.Add(ex.Message);
                }

                return JsonSerializer.Serialize(new { directories, errors });
            });
        }

        /// <summary>
        /// Fast recursive file walk with IgnoreInaccessible = true.
        /// Pass extensions such as [".mp3", ".flac", ".ogg"] (case-insensitive) or null/empty for all files.
        /// </summary>
        public static Task<string> WalkDirectoryJsonAsync(string dirPath, string[] extensions = null)
        {
            return Task.Run(() =>
            {
                var results = new List<string>();
                if (string.IsNullOrWhiteSpace(dirPath) || !Directory.Exists(dirPath))
                {
                    return "[]";
                }

                HashSet<string> extSet = null;
                if (extensions != null && extensions.Length > 0)
                {
                    extSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    foreach (string raw in extensions)
                    {
                        if (string.IsNullOrWhiteSpace(raw))
                        {
                            continue;
                        }
                        string norm = raw.StartsWith(".") ? raw : "." + raw;
                        extSet.Add(norm);
                    }
                }

                var opts = new EnumerationOptions
                {
                    IgnoreInaccessible = true,
                    RecurseSubdirectories = true,
                    AttributesToSkip = FileAttributes.System | FileAttributes.ReparsePoint
                };

                try
                {
                    foreach (string file in Directory.EnumerateFiles(dirPath, "*", opts))
                    {
                        if (extSet == null || extSet.Contains(Path.GetExtension(file)))
                        {
                            results.Add(file);
                        }
                    }
                }
                catch (Exception ex)
                {
                    DyadLogger.Warn($"WalkDirectory partial error for '{dirPath}': {ex.Message}", nameof(DyadFileSystem));
                }

                return JsonSerializer.Serialize(results);
            });
        }

        #endregion

        #region Read / Write / Mutate

        public static string ReadText(string filePath) => File.ReadAllText(filePath, Encoding.UTF8);

        public static Task<string> ReadTextAsync(string filePath) => File.ReadAllTextAsync(filePath, Encoding.UTF8);

        public static Task<string[]> ReadLinesAsync(string filePath) => File.ReadAllLinesAsync(filePath, Encoding.UTF8);

        public static byte[] ReadBytes(string filePath) => File.ReadAllBytes(filePath);

        public static Task<byte[]> ReadBytesAsync(string filePath) => File.ReadAllBytesAsync(filePath);

        public static void WriteText(string filePath, string text)
        {
            string dir = Path.GetDirectoryName(filePath);
            if (!string.IsNullOrEmpty(dir))
            {
                Directory.CreateDirectory(dir);
            }

            File.WriteAllText(filePath, text ?? string.Empty, Encoding.UTF8);
        }

        /// <summary>
        /// Atomic write (temp file in same directory + overwrite move) for config.json and playlist files.
        /// </summary>
        public static void WriteTextAtomic(string filePath, string text)
        {
            string dir = Path.GetDirectoryName(filePath);
            if (!string.IsNullOrEmpty(dir))
            {
                Directory.CreateDirectory(dir);
            }

            string tempPath = filePath + "." + Guid.NewGuid().ToString("N") + ".tmp";
            File.WriteAllText(tempPath, text ?? string.Empty, Encoding.UTF8);
            File.Move(tempPath, filePath, overwrite: true);
        }

        public static Task WriteTextAtomicAsync(string filePath, string text) => Task.Run(() => WriteTextAtomic(filePath, text));

        public static void WriteBytes(string filePath, byte[] bytes)
        {
            string dir = Path.GetDirectoryName(filePath);
            if (!string.IsNullOrEmpty(dir))
            {
                Directory.CreateDirectory(dir);
            }

            File.WriteAllBytes(filePath, bytes ?? Array.Empty<byte>());
        }

        public static Task WriteBytesAsync(string filePath, byte[] bytes) => Task.Run(() => WriteBytes(filePath, bytes));

        public static Task AppendLineAsync(string filePath, string line)
        {
            return Task.Run(() =>
            {
                string dir = Path.GetDirectoryName(filePath);
                if (!string.IsNullOrEmpty(dir))
                {
                    Directory.CreateDirectory(dir);
                }

                File.AppendAllText(filePath, (line ?? string.Empty) + Environment.NewLine, Encoding.UTF8);
            });
        }

        public static void CopyFile(string src, string dest, bool overwrite = true)
        {
            string dir = Path.GetDirectoryName(dest);
            if (!string.IsNullOrEmpty(dir))
            {
                Directory.CreateDirectory(dir);
            }

            File.Copy(src, dest, overwrite);
        }

        public static void MoveFile(string src, string dest, bool overwrite = true)
        {
            string dir = Path.GetDirectoryName(dest);
            if (!string.IsNullOrEmpty(dir))
            {
                Directory.CreateDirectory(dir);
            }

            File.Move(src, dest, overwrite);
        }

        public static void DeleteFileIfExists(string filePath)
        {
            if (!string.IsNullOrWhiteSpace(filePath) && File.Exists(filePath))
            {
                File.Delete(filePath);
            }
        }

        public static Task DeleteFileIfExistsAsync(string filePath) => Task.Run(() => DeleteFileIfExists(filePath));

        public static void DeleteDirectoryRecursively(string dirPath)
        {
            if (!string.IsNullOrWhiteSpace(dirPath) && Directory.Exists(dirPath))
            {
                Directory.Delete(dirPath, recursive: true);
            }
        }

        #endregion

        #region Shell & Recycle Bin

        public static Task MoveFileToTrashAsync(string filePath)
        {
            return Task.Run(() =>
            {
                if (string.IsNullOrWhiteSpace(filePath) || (!File.Exists(filePath) && !Directory.Exists(filePath)))
                {
                    return;
                }

                var op = new SHFILEOPSTRUCTW
                {
                    wFunc = FO_DELETE,
                    pFrom = filePath + "\0\0",
                    fFlags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI
                };

                int result = SHFileOperationW(ref op);
                if (result != 0)
                {
                    throw new IOException($"SHFileOperationW failed with code {result} for '{filePath}'");
                }
            });
        }

        public static Task OpenExternalUrlAsync(string url)
        {
            return Task.Run(() =>
            {
                if (string.IsNullOrWhiteSpace(url))
                {
                    return;
                }

                if (!Uri.TryCreate(url, UriKind.Absolute, out Uri uri) ||
                    (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeMailto))
                {
                    throw new ArgumentException($"Unsupported external URL scheme: {url}");
                }

                Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
            });
        }

        public static Task OpenPathAsync(string path)
        {
            return Task.Run(() =>
            {
                if (string.IsNullOrWhiteSpace(path))
                {
                    return;
                }

                Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
            });
        }

        public static void ShowFileInExplorer(string filePath)
        {
            if (string.IsNullOrWhiteSpace(filePath))
            {
                return;
            }

            string normalized = Path.GetFullPath(filePath);
            Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{normalized}\"")
            {
                UseShellExecute = true
            });
        }

        #endregion

        #region Native WinUI 3 Pickers (InitializeWithWindow HWND wired)

        public static async Task<string> ShowSelectFolderDialogAsync(string title = "")
        {
            IntPtr hwnd = DyadDesktopShell.CurrentHwnd;
            var picker = new FolderPicker
            {
                SuggestedStartLocation = PickerLocationId.MusicLibrary,
                ViewMode = PickerViewMode.List
            };
            picker.FileTypeFilter.Add("*");

            if (hwnd != IntPtr.Zero)
            {
                InitializeWithWindow.Initialize(picker, hwnd);
            }

            try
            {
                var folder = await picker.PickSingleFolderAsync();
                return folder?.Path ?? string.Empty;
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"FolderPicker failed ({ex.Message}); falling back to Win32 IFileOpenDialog.", nameof(DyadFileSystem));
                return ShowWin32FolderDialog(hwnd, title);
            }
        }

        public static async Task<string> ShowSelectFileDialogAsync(string title = "", string[] extensions = null)
        {
            IntPtr hwnd = DyadDesktopShell.CurrentHwnd;
            var picker = new FileOpenPicker
            {
                SuggestedStartLocation = PickerLocationId.MusicLibrary,
                ViewMode = PickerViewMode.List
            };

            if (extensions != null && extensions.Length > 0)
            {
                foreach (string ext in extensions)
                {
                    if (string.IsNullOrWhiteSpace(ext))
                    {
                        continue;
                    }
                    string norm = ext == "*" || ext.StartsWith(".") ? ext : "." + ext;
                    picker.FileTypeFilter.Add(norm);
                }
            }
            else
            {
                picker.FileTypeFilter.Add("*");
            }

            if (hwnd != IntPtr.Zero)
            {
                InitializeWithWindow.Initialize(picker, hwnd);
            }

            var file = await picker.PickSingleFileAsync();
            return file?.Path ?? string.Empty;
        }

        public static async Task<string> ShowSaveFileDialogAsync(string title = "", string defaultFileName = "", string[] extensions = null)
        {
            IntPtr hwnd = DyadDesktopShell.CurrentHwnd;
            var picker = new FileSavePicker
            {
                SuggestedStartLocation = PickerLocationId.MusicLibrary,
                SuggestedFileName = string.IsNullOrWhiteSpace(defaultFileName) ? "playlist" : defaultFileName
            };

            var extList = new List<string>();
            if (extensions != null && extensions.Length > 0)
            {
                foreach (string ext in extensions)
                {
                    if (string.IsNullOrWhiteSpace(ext))
                    {
                        continue;
                    }
                    extList.Add(ext.StartsWith(".") ? ext : "." + ext);
                }
            }

            if (extList.Count == 0)
            {
                extList.Add(".m3u8");
                extList.Add(".m3u");
            }

            picker.FileTypeChoices.Add(string.IsNullOrWhiteSpace(title) ? "Files" : title, extList);

            if (hwnd != IntPtr.Zero)
            {
                InitializeWithWindow.Initialize(picker, hwnd);
            }

            var file = await picker.PickSaveFileAsync();
            return file?.Path ?? string.Empty;
        }

        private static string ShowWin32FolderDialog(IntPtr hwnd, string title)
        {
            IFileOpenDialog dialog = null;
            try
            {
                dialog = (IFileOpenDialog)new FileOpenDialogCom();
                dialog.GetOptions(out uint options);
                dialog.SetOptions(options | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM);
                if (!string.IsNullOrWhiteSpace(title))
                {
                    dialog.SetTitle(title);
                }

                int hr = dialog.Show(hwnd);
                if (hr == 0)
                {
                    dialog.GetResult(out IShellItem item);
                    if (item != null)
                    {
                        item.GetDisplayName(SIGDN_FILESYSPATH, out string path);
                        Marshal.ReleaseComObject(item);
                        return path ?? string.Empty;
                    }
                }
            }
            catch (Exception ex)
            {
                DyadLogger.Error($"Win32 folder dialog failed: {ex.Message}", nameof(DyadFileSystem));
            }
            finally
            {
                if (dialog != null)
                {
                    Marshal.ReleaseComObject(dialog);
                }
            }

            return string.Empty;
        }

        #endregion

        #region Win32 Interop

        private const uint FO_DELETE = 0x0003;
        private const ushort FOF_SILENT = 0x0004;
        private const ushort FOF_NOCONFIRMATION = 0x0010;
        private const ushort FOF_ALLOWUNDO = 0x0040;
        private const ushort FOF_NOERRORUI = 0x0400;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct SHFILEOPSTRUCTW
        {
            public IntPtr hwnd;
            public uint wFunc;
            [MarshalAs(UnmanagedType.LPWStr)] public string pFrom;
            [MarshalAs(UnmanagedType.LPWStr)] public string pTo;
            public ushort fFlags;
            [MarshalAs(UnmanagedType.Bool)] public bool fAnyOperationsAborted;
            public IntPtr hNameMappings;
            [MarshalAs(UnmanagedType.LPWStr)] public string lpszProgressTitle;
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        private static extern int SHFileOperationW(ref SHFILEOPSTRUCTW FileOp);

        private const uint FOS_PICKFOLDERS = 0x00000020;
        private const uint FOS_FORCEFILESYSTEM = 0x00000040;
        private const uint SIGDN_FILESYSPATH = 0x80058000;

        [ComImport]
        [Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
        private class FileOpenDialogCom { }

        [ComImport]
        [Guid("d57c7288-d4ad-4768-be02-9d969532d960")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IFileOpenDialog
        {
            [PreserveSig] int Show(IntPtr parent);
            void SetFileTypes();
            void SetFileTypeIndex(uint iFileType);
            void GetFileTypeIndex(out uint piFileType);
            void Advise();
            void Unadvise();
            void SetOptions(uint fos);
            void GetOptions(out uint pfos);
            void SetDefaultFolder(IShellItem psi);
            void SetFolder(IShellItem psi);
            void GetFolder(out IShellItem ppsi);
            void GetCurrentSelection(out IShellItem ppsi);
            void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);
            void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);
            void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);
            void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);
            void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);
            void GetResult(out IShellItem ppsi);
        }

        [ComImport]
        [Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IShellItem
        {
            void BindToHandler();
            void GetParent();
            void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);
            void GetAttributes();
            void Compare();
        }

        #endregion
    }
}
