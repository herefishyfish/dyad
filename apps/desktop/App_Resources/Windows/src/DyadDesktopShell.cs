using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.UI;
using Microsoft.UI.Input;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Input;
using Windows.ApplicationModel.DataTransfer;
using Windows.Graphics;
using Windows.Media;
using Windows.Storage;
using Windows.Storage.Streams;
using Windows.System;
using Windows.UI;
using Windows.UI.Core;
using Windows.UI.ViewManagement;
using WinRT;

namespace Dyad.Native
{
    /// <summary>
    /// Thin C# Windows Desktop Shell strictly for WinUI 3 / Win32 OS integration:
    /// - Visible AppWindow &amp; HWND resolution via XamlRoot.ContentIslandEnvironment.AppWindowId
    /// - Custom frameless titlebar, drag/passthrough regions, Full vs Cover Player modes, WM_GETMINMAXINFO
    /// - Windows SMTC (SystemMediaTransportControls)
    /// - Win32 System Tray (Shell_NotifyIconW + TrackPopupMenuEx)
    /// - Windows Taskbar Thumbar buttons (ITaskbarList3)
    /// - UISettings dark theme &amp; accent color monitoring
    /// - Window-level PreviewKeyDown keyboard shortcuts
    /// - External Explorer drag-and-drop (AllowDrop / Drop)
    /// - Single-instance Mutex + NamedPipe CLI argument forwarding
    /// </summary>
    public sealed class DyadDesktopShell : IDisposable
    {
        private const string AppUserModelId = "app.dyad.audio";
        private const string SingleInstanceMutexName = "Local\\Dyad.SingleInstance.Lock";
        private const string SingleInstancePipeName = "Dyad.SingleInstance.Pipe";

        private const int FullMinWidthDip = 700;
        private const int FullMinHeightDip = 500;
        private const int FullDefaultWidthDip = 1000;
        private const int FullDefaultHeightDip = 650;

        private const int CoverWidthDip = 350;
        private const int CoverHeightDip = 430;

        private const uint WM_APP_TRAY = 0x8001;
        private const uint WM_GETMINMAXINFO = 0x0024;
        private const uint WM_MOVING = 0x0216;
        private const uint WM_COMMAND = 0x0111;
        private const uint WM_LBUTTONUP = 0x0202;
        private const uint WM_LBUTTONDBLCLK = 0x0203;
        private const uint WM_RBUTTONUP = 0x0205;
        private const uint WM_CONTEXTMENU = 0x007B;
        private const uint WM_SIZE = 0x0005;
        private const uint WM_MOUSEACTIVATE = 0x0021;
        private const uint WM_WINDOWPOSCHANGING = 0x0046;
        private const int SIZE_MINIMIZED = 1;
        private const int GWL_EXSTYLE = -20;
        private const long WS_EX_NOACTIVATE = 0x08000000L;
        private const int SW_SHOWNOACTIVATE = 4;
        private const uint SWP_NOSIZE = 0x0001;
        private const uint SWP_NOMOVE = 0x0002;
        private const uint SWP_NOZORDER = 0x0004;
        private const uint SWP_NOACTIVATE = 0x0010;
        private const uint SWP_SHOWWINDOW = 0x0040;
        private static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
        private static readonly IntPtr MA_NOACTIVATE = new IntPtr(3);

        private const int TrayIconId = 100;
        private const int TrayMenuShowId = 2001;
        private const int TrayMenuExitId = 2002;

        private const uint ThumbarPrevId = 1001;
        private const uint ThumbarPlayPauseId = 1002;
        private const uint ThumbarNextId = 1003;
        private const int THBN_CLICKED = 0x1800;

        private static readonly UIntPtr SubclassId = new UIntPtr(0xD09A11E);
        private static readonly UIntPtr SelfTestSubclassId = new UIntPtr(0xD09A5E1F);
        private static SUBCLASSPROC _selfTestSubclassProc;
        private static IntPtr _selfTestSubclassedHwnd = IntPtr.Zero;

        public static DyadDesktopShell Instance { get; } = new DyadDesktopShell();

        public static IntPtr CurrentHwnd => Instance._hwnd;

        public static string SelfTestOutputDir =>
            (Environment.GetEnvironmentVariable("DYAD_SELFTEST_OUT") ?? string.Empty).Trim();

        public static bool IsSelfTestMode => !string.IsNullOrWhiteSpace(SelfTestOutputDir);

        public string GetSelfTestOutputDir() => SelfTestOutputDir;

        public static void PrepareSelfTestWindow(Window window)
        {
            if (!IsSelfTestMode || window == null)
            {
                return;
            }

            try
            {
                IntPtr hwnd = WinRT.Interop.WindowNative.GetWindowHandle(window);
                if (hwnd == IntPtr.Zero)
                {
                    return;
                }

                ApplyNoActivateStyle(hwnd);
                if (_selfTestSubclassedHwnd != hwnd)
                {
                    _selfTestSubclassProc = SelfTestNoActivateSubclassProc;
                    if (SetWindowSubclass(hwnd, _selfTestSubclassProc, SelfTestSubclassId, IntPtr.Zero))
                    {
                        _selfTestSubclassedHwnd = hwnd;
                    }
                }
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"PrepareSelfTestWindow failed: {ex.Message}", nameof(DyadDesktopShell));
            }
        }

        public static void ShowSelfTestWindowNoActivate(Window window)
        {
            if (!IsSelfTestMode || window == null)
            {
                return;
            }

            try
            {
                PrepareSelfTestWindow(window);
                IntPtr hwnd = WinRT.Interop.WindowNative.GetWindowHandle(window);
                if (hwnd == IntPtr.Zero)
                {
                    return;
                }

                ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                SetWindowPos(
                    hwnd,
                    HWND_BOTTOM,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"ShowSelfTestWindowNoActivate failed: {ex.Message}", nameof(DyadDesktopShell));
            }
        }

        private static void ApplyNoActivateStyle(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero)
            {
                return;
            }

            IntPtr ex = GetWindowLongPtr64(hwnd, GWL_EXSTYLE);
            long next = ex.ToInt64() | WS_EX_NOACTIVATE;
            if (next != ex.ToInt64())
            {
                SetWindowLongPtr64(hwnd, GWL_EXSTYLE, new IntPtr(next));
            }
        }

        private static IntPtr SelfTestNoActivateSubclassProc(
            IntPtr hWnd,
            uint uMsg,
            IntPtr wParam,
            IntPtr lParam,
            UIntPtr uIdSubclass,
            IntPtr dwRefData)
        {
            if (uMsg == WM_MOUSEACTIVATE)
            {
                return MA_NOACTIVATE;
            }

            if (uMsg == WM_WINDOWPOSCHANGING && lParam != IntPtr.Zero)
            {
                var wp = Marshal.PtrToStructure<WINDOWPOS>(lParam);
                wp.hwndInsertAfter = HWND_BOTTOM;
                wp.flags = (wp.flags | SWP_NOACTIVATE) & ~SWP_NOZORDER;
                Marshal.StructureToPtr(wp, lParam, false);
            }

            return DefSubclassProc(hWnd, uMsg, wParam, lParam);
        }

        public void EnsureBackgroundNoActivate()
        {
            if (!IsSelfTestMode)
            {
                return;
            }

            if (_visibleWindow != null)
            {
                ShowSelfTestWindowNoActivate(_visibleWindow);
            }
            else if (_hwnd != IntPtr.Zero)
            {
                ApplyNoActivateStyle(_hwnd);
                ShowWindow(_hwnd, SW_SHOWNOACTIVATE);
                SetWindowPos(_hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
            }
        }

        public Task<string> CaptureSelfTestPngAsync(string pngPath)
        {
            return Task.Run(() =>
            {
                string mode = NativeScript.Experiment.MasonV2.NsMasonBatchWinUIBackend.GetConfiguredBackend();
                if (string.Equals(mode, "v2", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(mode, "legacy", StringComparison.OrdinalIgnoreCase))
                {
                    return NativeScript.Experiment.MasonV2.NsMasonWinUIBackend.CaptureRootPng(pngPath);
                }
                return NativeScript.Experiment.MasonV2.NsMasonBatchWinUIBackend.CaptureRootPng(pngPath);
            });
        }

        public void AppendSelfTestConsoleLine(string line)
        {
            string outDir = SelfTestOutputDir;
            if (string.IsNullOrWhiteSpace(outDir))
            {
                return;
            }

            try
            {
                Directory.CreateDirectory(outDir);
                File.AppendAllText(
                    Path.Combine(outDir, "console.log"),
                    $"{DateTime.Now:HH:mm:ss.fff} {line}{Environment.NewLine}",
                    Encoding.UTF8);
            }
            catch
            {
            }
        }

        public void ExitSelfTest(int exitCode = 0)
        {
            DyadLogger.Info($"Self-test exiting cleanly with code {exitCode}.", nameof(DyadDesktopShell));
            try
            {
                ConfirmClose();
            }
            catch
            {
            }
            _ = Task.Run(async () =>
            {
                await Task.Delay(800).ConfigureAwait(false);
                Environment.Exit(exitCode);
            });
        }

        // Events raised off-blocking via ThreadPool so native callbacks never stall WinUI/Win32 threads.
        public event EventHandler<string> BoundsChanged;
        public event EventHandler BeforeClose;
        public event EventHandler<string> MediaCommand;
        public event EventHandler<double> MediaSeekRequested;
        public event EventHandler TrayShowRequested;
        public event EventHandler TrayExitRequested;
        public event EventHandler<string> SystemThemeChanged;
        public event EventHandler<string> KeyShortcut;
        public event EventHandler<string> KeyShortcutJson;
        public event EventHandler<string> FilesOpened;

        private readonly object _sync = new object();
        private readonly List<string> _initialFiles = new List<string>();
        private readonly UISettings _uiSettings = new UISettings();
        private readonly WindowChromeRegionHost _chromeRegions = new WindowChromeRegionHost();
        private readonly WindowShutdownCoordinator _shutdown = new WindowShutdownCoordinator();

        private FrameworkElement _rootElement;
        private Window _visibleWindow;
        private XamlRoot _xamlRoot;
        private Microsoft.UI.Dispatching.DispatcherQueue _dispatcherQueue;
        private UIElement _keyRoot;
        private Microsoft.UI.WindowId _windowId;
        private AppWindow _appWindow;
        private IntPtr _hwnd = IntPtr.Zero;
        private SUBCLASSPROC _subclassProc;
        private bool _subclassInstalled;
        private uint _wmTaskbarButtonCreated;

        private int _minWidthDip = FullMinWidthDip;
        private int _minHeightDip = FullMinHeightDip;
        private bool _isCoverMode;
        private bool _useSystemTitleBar;
        private bool _lockPosition;
        private bool _closeToTray;
        private bool _minimizeToTray;
        private double _lastAppliedScale;
        private RECT _lockedWindowRect;
        private bool _hasLockedRect;

        private Timer _boundsDebounceTimer;

        // SMTC
        private SystemMediaTransportControls _smtc;

        // Tray
        private bool _trayVisible;
        private string _trayTooltip = "Dyad";
        private string _trayShowLabel = "Show Dyad";
        private string _trayExitLabel = "Exit";
        private IntPtr _trayIconHandle = IntPtr.Zero;

        // Taskbar thumbar
        private ITaskbarList3 _taskbarList;
        private bool _thumbarAdded;
        private bool _lastTaskbarIsPlaying;
        private string _lastPrevTip = "Previous";
        private string _lastPlayPauseTip = "Play/Pause";
        private string _lastNextTip = "Next";
        private IntPtr _icoPrev = IntPtr.Zero;
        private IntPtr _icoPlay = IntPtr.Zero;
        private IntPtr _icoPause = IntPtr.Zero;
        private IntPtr _icoNext = IntPtr.Zero;

        // Single-instance
        private Mutex _singleInstanceMutex;
        private CancellationTokenSource _pipeCts;
        private bool _singleInstanceInitialized;
        private bool _disposed;

        private DyadDesktopShell()
        {
            try
            {
                SetCurrentProcessExplicitAppUserModelID(AppUserModelId);
            }
            catch
            {
                // Ignore if packaged identity already assigns an AUMID.
            }

            _uiSettings.ColorValuesChanged += OnUiSettingsColorValuesChanged;
            AppDomain.CurrentDomain.ProcessExit += (_, _) => CleanupNativeResources();
            CaptureCliArguments(Environment.GetCommandLineArgs());
        }

        #region Attach & Window Resolution

        /// <summary>
        /// Attaches to the visible WinUI 3 window hosting the given NativeScript root FrameworkElement
        /// (`Application.getRootView().nativeViewProtected`).
        /// </summary>
        public bool Attach(object rootFrameworkElement, object hostWindow = null)
        {
            if (rootFrameworkElement is not FrameworkElement fe)
            {
                DyadLogger.Error("Attach called with non-FrameworkElement.", nameof(DyadDesktopShell));
                return false;
            }

            if (fe.XamlRoot == null || fe.XamlRoot.ContentIslandEnvironment == null)
            {
                DyadLogger.Warn("Attach called before XamlRoot/ContentIslandEnvironment is ready.", nameof(DyadDesktopShell));
                return false;
            }

            var windowId = fe.XamlRoot.ContentIslandEnvironment.AppWindowId;
            var appWindow = AppWindow.GetFromWindowId(windowId);
            var hwnd = Win32Interop.GetWindowFromWindowId(windowId);

            if (appWindow == null || hwnd == IntPtr.Zero)
            {
                DyadLogger.Error("Failed to resolve visible AppWindow or HWND.", nameof(DyadDesktopShell));
                return false;
            }

            DetachEvents();
            _chromeRegions.ResetPointerState();

            _rootElement = fe;
            _visibleWindow = hostWindow as Window;
            _xamlRoot = fe.XamlRoot;
            _dispatcherQueue = fe.DispatcherQueue ?? Microsoft.UI.Dispatching.DispatcherQueue.GetForCurrentThread();
            _windowId = windowId;
            _appWindow = appWindow;
            _hwnd = hwnd;
            _lastAppliedScale = GetRasterizationScale();

            _appWindow.Changed += OnAppWindowChanged;
            _appWindow.Closing += OnAppWindowClosing;
            if (_xamlRoot != null)
            {
                _xamlRoot.Changed += OnXamlRootChanged;
            }

            InstallSubclass();
            if (IsSelfTestMode)
            {
                if (_visibleWindow != null)
                {
                    ShowSelfTestWindowNoActivate(_visibleWindow);
                }
                else
                {
                    EnsureBackgroundNoActivate();
                }
            }
            HookKeyboardAndDrop(fe);
            if (!IsSelfTestMode)
            {
                InitializeSmtc();
                InitializeTaskbarList();
            }

            DyadLogger.Info($"Attached to visible WinUI 3 window HWND=0x{hwnd.ToInt64():X}", nameof(DyadDesktopShell));
            return true;
        }

        public bool IsAttached => _hwnd != IntPtr.Zero && _appWindow != null;

        public double GetRasterizationScale()
        {
            if (_hwnd != IntPtr.Zero)
            {
                uint dpi = GetDpiForWindow(_hwnd);
                if (dpi > 0)
                {
                    return dpi / 96.0;
                }
            }

            try
            {
                if (_xamlRoot != null && _xamlRoot.RasterizationScale > 0)
                {
                    return _xamlRoot.RasterizationScale;
                }
            }
            catch
            {
            }

            return 1.0;
        }

        #endregion

        #region Titlebar, Drag Regions, Window Controls & Modes

        public void SetTitleBarMode(bool useSystemTitleBar)
        {
            _useSystemTitleBar = useSystemTitleBar;
            if (_appWindow == null || !AppWindowTitleBar.IsCustomizationSupported())
            {
                return;
            }

            RunOnUiThread(() =>
            {
                if (_appWindow == null)
                {
                    return;
                }

                var tb = _appWindow.TitleBar;
                if (useSystemTitleBar)
                {
                    tb.ExtendsContentIntoTitleBar = false;
                    tb.PreferredHeightOption = TitleBarHeightOption.Standard;
                    tb.ResetToDefault();
                    ClearNonClientRegions();
                }
                else
                {
                    tb.ExtendsContentIntoTitleBar = true;
                    tb.PreferredHeightOption = TitleBarHeightOption.Collapsed;
                    tb.ButtonBackgroundColor = Colors.Transparent;
                    tb.ButtonInactiveBackgroundColor = Colors.Transparent;
                    tb.ButtonHoverBackgroundColor = Color.FromArgb(32, 255, 255, 255);
                    tb.ButtonPressedBackgroundColor = Color.FromArgb(56, 255, 255, 255);
                    ApplyNonClientRegions();
                }
            });
        }

        public void SetDragRectanglesJson(string dragRectsJson, string passthroughRectsJson = null, string maximizeRectsJson = null)
        {
            _chromeRegions.SetRegionsJson(dragRectsJson, passthroughRectsJson, maximizeRectsJson);

            if (_appWindow == null || _shutdown.IsClosing)
            {
                return;
            }

            RunOnUiThread(ApplyNonClientRegions);
        }

        public void BeginDragMove()
        {
            // No-op on Windows: native WinUI 3 SetDragRectangles / InputNonClientPointerSource handles
            // dragging directly so PostMessage(WM_NCLBUTTONDOWN, HTCAPTION) can never strand the move loop.
        }

        private void OnXamlRootChanged(XamlRoot sender, XamlRootChangedEventArgs args)
        {
            if (_shutdown.IsClosing)
            {
                return;
            }

            double scale = GetRasterizationScale();
            if (Math.Abs(scale - _lastAppliedScale) > 0.001)
            {
                _lastAppliedScale = scale;
                ApplyNonClientRegions();
            }
        }

        private void ClearNonClientRegions()
        {
            _chromeRegions.Clear(_windowId);
        }

        private void ApplyNonClientRegions()
        {
            if (_appWindow == null || _shutdown.IsClosing)
            {
                return;
            }

            double scale = GetRasterizationScale();
            _lastAppliedScale = scale;
            _chromeRegions.Apply(_appWindow, _windowId, scale, _useSystemTitleBar, _isCoverMode, _lockPosition);
        }

        public void Minimize()
        {
            if (_appWindow == null)
            {
                return;
            }

            if (_minimizeToTray && _trayVisible)
            {
                Hide();
                return;
            }

            if (_appWindow.Presenter is OverlappedPresenter p)
            {
                p.Minimize();
            }
        }

        public bool IsMaximized()
        {
            return _appWindow?.Presenter is OverlappedPresenter p && p.State == OverlappedPresenterState.Maximized;
        }

        public void ToggleMaximize()
        {
            if (_appWindow?.Presenter is not OverlappedPresenter p || !p.IsMaximizable)
            {
                return;
            }

            if (p.State == OverlappedPresenterState.Maximized)
            {
                p.Restore();
            }
            else
            {
                p.Maximize();
            }
        }

        public void Restore()
        {
            if (_appWindow?.Presenter is OverlappedPresenter p)
            {
                p.Restore();
            }
        }

        public void Hide()
        {
            if (_hwnd != IntPtr.Zero)
            {
                ShowWindow(_hwnd, SW_HIDE);
            }
        }

        public void ShowAndActivate()
        {
            if (_hwnd == IntPtr.Zero)
            {
                return;
            }

            if (IsSelfTestMode)
            {
                EnsureBackgroundNoActivate();
                return;
            }

            ShowWindow(_hwnd, SW_RESTORE);
            if (_appWindow != null)
            {
                _appWindow.Show();
            }

            SetForegroundWindow(_hwnd);
        }

        public void Close()
        {
            if (_hwnd == IntPtr.Zero)
            {
                return;
            }

            if (_closeToTray && _trayVisible && !_shutdown.IsClosing)
            {
                Hide();
                return;
            }

            PostMessage(_hwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
        }

        public void ConfirmClose()
        {
            _shutdown.ConfirmClose(
                _dispatcherQueue,
                _visibleWindow,
                _hwnd,
                _windowId,
                DetachAndClearWindowOnClose);
        }

        private void DetachAndClearWindowOnClose()
        {
            DetachEvents();
            CleanupNativeResources();
            _appWindow = null;
            _visibleWindow = null;
            _hwnd = IntPtr.Zero;
        }

        private void RunOnUiThread(Action action)
        {
            if (_shutdown.IsClosing)
            {
                return;
            }

            var dq = _dispatcherQueue;
            if (dq == null)
            {
                if (Microsoft.UI.Dispatching.DispatcherQueue.GetForCurrentThread() != null)
                {
                    action();
                }
                else
                {
                    DyadLogger.Warn("RunOnUiThread skipped: UI DispatcherQueue is unavailable off-thread.", nameof(DyadDesktopShell));
                }
                return;
            }

            if (dq.HasThreadAccess)
            {
                action();
                return;
            }

            if (!dq.TryEnqueue(() => action()))
            {
                DyadLogger.Warn("RunOnUiThread skipped: DispatcherQueue.TryEnqueue returned false.", nameof(DyadDesktopShell));
            }
        }

        public void SetAlwaysOnTop(bool alwaysOnTop)
        {
            if (_appWindow?.Presenter is OverlappedPresenter p)
            {
                p.IsAlwaysOnTop = alwaysOnTop;
            }
        }

        public void SetLockPosition(bool lockPosition)
        {
            _lockPosition = lockPosition;
            if (lockPosition && _hwnd != IntPtr.Zero)
            {
                _hasLockedRect = GetWindowRect(_hwnd, out _lockedWindowRect);
            }
            else
            {
                _hasLockedRect = false;
            }
            RunOnUiThread(ApplyNonClientRegions);
        }

        public void SetCloseToTray(bool closeToTray) => _closeToTray = closeToTray;

        public void SetMinimizeToTray(bool minimizeToTray) => _minimizeToTray = minimizeToTray;

        /// <summary>
        /// Switches between "full" (1000x650, min 700x500, resizable) and "cover" (350x430, fixed, alwaysOnTop, lockPosition).
        /// </summary>
        public void SetPlayerMode(string mode, string boundsJson = null, bool alwaysOnTop = false, bool lockPosition = false)
        {
            if (_appWindow == null)
            {
                return;
            }

            bool cover = string.Equals(mode, "cover", StringComparison.OrdinalIgnoreCase);
            _isCoverMode = cover;
            _lockPosition = cover && lockPosition;

            WindowBoundsDto bounds = null;
            if (!string.IsNullOrWhiteSpace(boundsJson))
            {
                try
                {
                    bounds = JsonSerializer.Deserialize<WindowBoundsDto>(boundsJson, JsonOpts);
                }
                catch
                {
                }
            }

            if (cover)
            {
                _minWidthDip = CoverWidthDip;
                _minHeightDip = CoverHeightDip;

                if (_appWindow.Presenter is OverlappedPresenter p)
                {
                    if (p.State == OverlappedPresenterState.Maximized)
                    {
                        p.Restore();
                    }
                    p.IsResizable = false;
                    p.IsMaximizable = false;
                    p.IsAlwaysOnTop = !IsSelfTestMode && alwaysOnTop;
                }

                int x = bounds?.X ?? int.MinValue;
                int y = bounds?.Y ?? int.MinValue;
                ApplyClampedBounds(x, y, CoverWidthDip, CoverHeightDip, maximized: false);

                if (_lockPosition && _hwnd != IntPtr.Zero)
                {
                    _hasLockedRect = GetWindowRect(_hwnd, out _lockedWindowRect);
                }
            }
            else
            {
                _minWidthDip = FullMinWidthDip;
                _minHeightDip = FullMinHeightDip;
                _hasLockedRect = false;

                if (_appWindow.Presenter is OverlappedPresenter p)
                {
                    p.IsAlwaysOnTop = false;
                    p.IsResizable = true;
                    p.IsMaximizable = true;
                }

                int width = Math.Max(FullMinWidthDip, bounds?.Width ?? FullDefaultWidthDip);
                int height = Math.Max(FullMinHeightDip, bounds?.Height ?? FullDefaultHeightDip);
                int x = bounds?.X ?? int.MinValue;
                int y = bounds?.Y ?? int.MinValue;
                ApplyClampedBounds(x, y, width, height, maximized: !IsSelfTestMode && (bounds?.IsMaximized ?? false));
            }

            ApplyNonClientRegions();
        }

        public string GetWindowBoundsJson()
        {
            if (_appWindow == null)
            {
                return JsonSerializer.Serialize(new
                {
                    x = 0,
                    y = 0,
                    width = FullDefaultWidthDip,
                    height = FullDefaultHeightDip,
                    clientWidth = FullDefaultWidthDip,
                    clientHeight = FullDefaultHeightDip,
                    isMaximized = false,
                    scale = 1.0
                });
            }

            double scale = GetRasterizationScale();
            var pos = _appWindow.Position;
            var size = _appWindow.Size;
            var clientSize = _appWindow.ClientSize;
            int outerWidthDip = (int)Math.Round(size.Width / scale);
            int outerHeightDip = (int)Math.Round(size.Height / scale);
            int clientWidthDip = clientSize.Width > 0 ? (int)Math.Round(clientSize.Width / scale) : outerWidthDip;
            int clientHeightDip = clientSize.Height > 0 ? (int)Math.Round(clientSize.Height / scale) : outerHeightDip;

            return JsonSerializer.Serialize(new
            {
                x = (int)Math.Round(pos.X / scale),
                y = (int)Math.Round(pos.Y / scale),
                width = outerWidthDip,
                height = outerHeightDip,
                clientWidth = clientWidthDip,
                clientHeight = clientHeightDip,
                isMaximized = IsMaximized(),
                scale
            });
        }

        public void SetWindowBounds(int x, int y, int width, int height, bool maximized)
        {
            ApplyClampedBounds(x, y, width, height, maximized);
        }

        private void ApplyClampedBounds(int xDip, int yDip, int widthDip, int heightDip, bool maximized)
        {
            if (_appWindow == null)
            {
                return;
            }

            double scale = GetRasterizationScale();
            int pxW = Math.Max((int)Math.Round(_minWidthDip * scale), (int)Math.Round(widthDip * scale));
            int pxH = Math.Max((int)Math.Round(_minHeightDip * scale), (int)Math.Round(heightDip * scale));

            DisplayArea displayArea;
            if (xDip != int.MinValue && yDip != int.MinValue)
            {
                var targetRect = new RectInt32((int)Math.Round(xDip * scale), (int)Math.Round(yDip * scale), pxW, pxH);
                displayArea = DisplayArea.GetFromRect(targetRect, DisplayAreaFallback.Nearest);
            }
            else
            {
                displayArea = DisplayArea.GetFromWindowId(_windowId, DisplayAreaFallback.Primary);
            }

            RectInt32 work = displayArea.WorkArea;
            pxW = Math.Min(pxW, work.Width);
            pxH = Math.Min(pxH, work.Height);

            int pxX = xDip == int.MinValue
                ? work.X + (work.Width - pxW) / 2
                : Math.Clamp((int)Math.Round(xDip * scale), work.X, Math.Max(work.X, work.X + work.Width - pxW));
            int pxY = yDip == int.MinValue
                ? work.Y + (work.Height - pxH) / 2
                : Math.Clamp((int)Math.Round(yDip * scale), work.Y, Math.Max(work.Y, work.Y + work.Height - pxH));

            _appWindow.MoveAndResize(new RectInt32(pxX, pxY, pxW, pxH));

            if (maximized && _appWindow.Presenter is OverlappedPresenter p && p.IsMaximizable)
            {
                p.Maximize();
            }
        }

        #endregion

        #region Windows SMTC (SystemMediaTransportControls)

        private void InitializeSmtc()
        {
            if (_hwnd == IntPtr.Zero || _smtc != null)
            {
                return;
            }

            try
            {
                _smtc = GetSmtcForWindow(_hwnd);
                if (_smtc == null)
                {
                    return;
                }

                _smtc.IsEnabled = true;
                _smtc.IsPlayEnabled = true;
                _smtc.IsPauseEnabled = true;
                _smtc.IsNextEnabled = true;
                _smtc.IsPreviousEnabled = true;
                _smtc.IsStopEnabled = true;

                _smtc.ButtonPressed += OnSmtcButtonPressed;
                _smtc.PlaybackPositionChangeRequested += OnSmtcPlaybackPositionChangeRequested;
                DyadLogger.Info("SMTC initialized.", nameof(DyadDesktopShell));
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"SMTC initialization skipped: {ex.Message}", nameof(DyadDesktopShell));
            }
        }

        public async Task SetMediaMetadataAsync(string title, string artist, string album, string artworkPath = null)
        {
            if (_smtc == null)
            {
                return;
            }

            try
            {
                var updater = _smtc.DisplayUpdater;
                updater.Type = MediaPlaybackType.Music;
                updater.MusicProperties.Title = title ?? string.Empty;
                updater.MusicProperties.Artist = artist ?? string.Empty;
                updater.MusicProperties.AlbumTitle = album ?? string.Empty;

                if (!string.IsNullOrWhiteSpace(artworkPath) && File.Exists(artworkPath))
                {
                    try
                    {
                        var file = await StorageFile.GetFileFromPathAsync(artworkPath);
                        updater.Thumbnail = RandomAccessStreamReference.CreateFromFile(file);
                    }
                    catch
                    {
                        updater.Thumbnail = null;
                    }
                }
                else
                {
                    updater.Thumbnail = null;
                }

                updater.Update();
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"SetMediaMetadataAsync error: {ex.Message}", nameof(DyadDesktopShell));
            }
        }

        public void SetMediaPlaybackState(string state, double positionSeconds = 0, double durationSeconds = 0, double playbackRate = 1.0)
        {
            if (_smtc == null)
            {
                return;
            }

            try
            {
                _smtc.PlaybackStatus = (state ?? string.Empty).ToLowerInvariant() switch
                {
                    "playing" => MediaPlaybackStatus.Playing,
                    "paused" => MediaPlaybackStatus.Paused,
                    "stopped" => MediaPlaybackStatus.Stopped,
                    _ => MediaPlaybackStatus.Closed
                };

                _smtc.PlaybackRate = playbackRate > 0 ? playbackRate : 1.0;

                if (durationSeconds > 0)
                {
                    double clampedPos = Math.Clamp(positionSeconds, 0, durationSeconds);
                    var timeline = new SystemMediaTransportControlsTimelineProperties
                    {
                        StartTime = TimeSpan.Zero,
                        MinSeekTime = TimeSpan.Zero,
                        Position = TimeSpan.FromSeconds(clampedPos),
                        MaxSeekTime = TimeSpan.FromSeconds(durationSeconds),
                        EndTime = TimeSpan.FromSeconds(durationSeconds)
                    };
                    _smtc.UpdateTimelineProperties(timeline);
                }
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"SetMediaPlaybackState error: {ex.Message}", nameof(DyadDesktopShell));
            }
        }

        private void OnSmtcButtonPressed(SystemMediaTransportControls sender, SystemMediaTransportControlsButtonPressedEventArgs args)
        {
            string cmd = args.Button switch
            {
                SystemMediaTransportControlsButton.Play => "play",
                SystemMediaTransportControlsButton.Pause => "pause",
                SystemMediaTransportControlsButton.Next => "next",
                SystemMediaTransportControlsButton.Previous => "previous",
                SystemMediaTransportControlsButton.Stop => "stop",
                _ => null
            };

            if (cmd != null)
            {
                DispatchNonBlocking(() => MediaCommand?.Invoke(this, cmd));
            }
        }

        private void OnSmtcPlaybackPositionChangeRequested(SystemMediaTransportControls sender, PlaybackPositionChangeRequestedEventArgs args)
        {
            double seconds = Math.Max(0, args.RequestedPlaybackPosition.TotalSeconds);
            DispatchNonBlocking(() => MediaSeekRequested?.Invoke(this, seconds));
        }

        private static unsafe SystemMediaTransportControls GetSmtcForWindow(IntPtr hwnd)
        {
            // Activate factory for Windows.Media.SystemMediaTransportControls and QI ISystemMediaTransportControlsInterop
            Guid interopIid = new Guid("DDB0472D-C911-4A1F-86D9-DC3D71A95F5A");
            Guid smtcIid = new Guid("99FA3FF4-1742-42A6-902E-087D41F965EC");

            IntPtr factoryPtr = ActivationFactory.Get("Windows.Media.SystemMediaTransportControls", interopIid).ThisPtr;
            if (factoryPtr == IntPtr.Zero)
            {
                return null;
            }

            // ISystemMediaTransportControlsInterop inherits IInspectable (6 methods: QI, AddRef, Release, GetIids, GetRuntimeClassName, GetTrustLevel),
            // so GetForWindow is vtable slot 6.
            IntPtr* vtable = *(IntPtr**)factoryPtr;
            var getForWindow = (delegate* unmanaged[Stdcall]<IntPtr, IntPtr, Guid*, IntPtr*, int>)vtable[6];
            IntPtr smtcPtr = IntPtr.Zero;
            int hr = getForWindow(factoryPtr, hwnd, &smtcIid, &smtcPtr);
            if (hr != 0 || smtcPtr == IntPtr.Zero)
            {
                return null;
            }

            try
            {
                return MarshalInspectable<SystemMediaTransportControls>.FromAbi(smtcPtr);
            }
            finally
            {
                Marshal.Release(smtcPtr);
            }
        }

        #endregion

        #region System Tray (Shell_NotifyIconW + TrackPopupMenuEx)

        public void SetTrayMenuLabels(string showLabel, string exitLabel)
        {
            if (!string.IsNullOrWhiteSpace(showLabel))
            {
                _trayShowLabel = showLabel;
            }
            if (!string.IsNullOrWhiteSpace(exitLabel))
            {
                _trayExitLabel = exitLabel;
            }
        }

        public void SetTrayVisible(bool visible, string tooltip = "Dyad", bool useDarkIcon = false)
        {
            if (_hwnd == IntPtr.Zero || IsSelfTestMode)
            {
                return;
            }

            if (!string.IsNullOrWhiteSpace(tooltip))
            {
                _trayTooltip = tooltip;
            }

            if (!visible)
            {
                RemoveTrayIcon();
                return;
            }

            IntPtr newIcon = LoadAssetIcon(useDarkIcon ? "tray_black.ico" : "tray_white.ico")
                ?? LoadAssetIcon("icon.ico")
                ?? IntPtr.Zero;

            if (newIcon != IntPtr.Zero)
            {
                ReplaceIcon(ref _trayIconHandle, newIcon);
            }

            var data = BuildNotifyIconData();
            uint msg = _trayVisible ? NIM_MODIFY : NIM_ADD;
            if (Shell_NotifyIconW(msg, ref data))
            {
                _trayVisible = true;
            }
        }

        public void UpdateTrayIcon(bool useDarkIcon)
        {
            if (!_trayVisible || _hwnd == IntPtr.Zero)
            {
                return;
            }

            SetTrayVisible(true, _trayTooltip, useDarkIcon);
        }

        private NOTIFYICONDATAW BuildNotifyIconData()
        {
            return new NOTIFYICONDATAW
            {
                cbSize = (uint)Marshal.SizeOf<NOTIFYICONDATAW>(),
                hWnd = _hwnd,
                uID = TrayIconId,
                uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP,
                uCallbackMessage = WM_APP_TRAY,
                hIcon = _trayIconHandle,
                szTip = _trayTooltip ?? "Dyad"
            };
        }

        private void RemoveTrayIcon()
        {
            if (_trayVisible && _hwnd != IntPtr.Zero)
            {
                var data = BuildNotifyIconData();
                Shell_NotifyIconW(NIM_DELETE, ref data);
            }
            _trayVisible = false;
            DestroyIconIfValid(ref _trayIconHandle);
        }

        private void ShowTrayContextMenu()
        {
            if (_hwnd == IntPtr.Zero)
            {
                return;
            }

            IntPtr menu = CreatePopupMenu();
            if (menu == IntPtr.Zero)
            {
                return;
            }

            try
            {
                AppendMenuW(menu, MF_STRING, (UIntPtr)TrayMenuShowId, _trayShowLabel);
                AppendMenuW(menu, MF_SEPARATOR, UIntPtr.Zero, null);
                AppendMenuW(menu, MF_STRING, (UIntPtr)TrayMenuExitId, _trayExitLabel);

                GetCursorPos(out POINT pt);
                SetForegroundWindow(_hwnd);
                uint cmd = TrackPopupMenuEx(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON | TPM_BOTTOMALIGN, pt.X, pt.Y, _hwnd, IntPtr.Zero);
                PostMessage(_hwnd, 0, IntPtr.Zero, IntPtr.Zero);

                if (cmd == TrayMenuShowId)
                {
                    DispatchNonBlocking(() => TrayShowRequested?.Invoke(this, EventArgs.Empty));
                }
                else if (cmd == TrayMenuExitId)
                {
                    DispatchNonBlocking(() => TrayExitRequested?.Invoke(this, EventArgs.Empty));
                }
            }
            finally
            {
                DestroyMenu(menu);
            }
        }

        #endregion

        #region Taskbar Thumbnail Toolbar (ITaskbarList3)

        private void InitializeTaskbarList()
        {
            if (_taskbarList != null)
            {
                return;
            }

            try
            {
                _taskbarList = (ITaskbarList3)new TaskbarListCom();
                _taskbarList.HrInit();
                _icoPrev = LoadAssetIcon("taskbar_previous.ico") ?? IntPtr.Zero;
                _icoPlay = LoadAssetIcon("taskbar_play.ico") ?? IntPtr.Zero;
                _icoPause = LoadAssetIcon("taskbar_pause.ico") ?? IntPtr.Zero;
                _icoNext = LoadAssetIcon("taskbar_next.ico") ?? IntPtr.Zero;
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"ITaskbarList3 init failed: {ex.Message}", nameof(DyadDesktopShell));
            }
        }

        public void UpdateTaskbarControls(bool isPlaying, string previousTooltip = "Previous", string playPauseTooltip = "Play/Pause", string nextTooltip = "Next")
        {
            _lastTaskbarIsPlaying = isPlaying;
            _lastPrevTip = previousTooltip ?? "Previous";
            _lastPlayPauseTip = playPauseTooltip ?? "Play/Pause";
            _lastNextTip = nextTooltip ?? "Next";

            if (_taskbarList == null || _hwnd == IntPtr.Zero)
            {
                return;
            }

            try
            {
                var buttons = new THUMBBUTTON[3];
                buttons[0] = MakeThumbButton(ThumbarPrevId, _icoPrev, _lastPrevTip);
                buttons[1] = MakeThumbButton(ThumbarPlayPauseId, isPlaying ? _icoPause : _icoPlay, _lastPlayPauseTip);
                buttons[2] = MakeThumbButton(ThumbarNextId, _icoNext, _lastNextTip);

                if (!_thumbarAdded)
                {
                    int hr = _taskbarList.ThumbBarAddButtons(_hwnd, (uint)buttons.Length, buttons);
                    if (hr == 0)
                    {
                        _thumbarAdded = true;
                    }
                }
                else
                {
                    _taskbarList.ThumbBarUpdateButtons(_hwnd, (uint)buttons.Length, buttons);
                }
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"UpdateTaskbarControls failed: {ex.Message}", nameof(DyadDesktopShell));
            }
        }

        private static THUMBBUTTON MakeThumbButton(uint id, IntPtr hIcon, string tooltip)
        {
            return new THUMBBUTTON
            {
                dwMask = THB_ICON | THB_TOOLTIP | THB_FLAGS,
                iId = id,
                hIcon = hIcon,
                szTip = tooltip.Length > 259 ? tooltip.Substring(0, 259) : tooltip,
                dwFlags = THBF_ENABLED
            };
        }

        #endregion

        #region System Theme & Accent Color

        public bool ShouldUseDarkColors()
        {
            try
            {
                Color bg = _uiSettings.GetColorValue(UIColorType.Background);
                return ((5 * bg.G) + (2 * bg.R) + bg.B) <= (8 * 128);
            }
            catch
            {
                return true;
            }
        }

        public string GetSystemAccentColor()
        {
            try
            {
                Color accent = _uiSettings.GetColorValue(UIColorType.Accent);
                return $"#{accent.R:X2}{accent.G:X2}{accent.B:X2}";
            }
            catch
            {
                return "#FB1F60";
            }
        }

        private void OnUiSettingsColorValuesChanged(UISettings sender, object args)
        {
            string payload = JsonSerializer.Serialize(new
            {
                isDark = ShouldUseDarkColors(),
                accentHex = GetSystemAccentColor()
            });
            DispatchNonBlocking(() => SystemThemeChanged?.Invoke(this, payload));
        }

        #endregion

        #region Keyboard Shortcuts & External Explorer Drop

        private void HookKeyboardAndDrop(FrameworkElement fe)
        {
            _keyRoot = fe.XamlRoot?.Content ?? fe;
            _keyRoot.PreviewKeyDown += OnPreviewKeyDown;

            fe.AllowDrop = true;
            fe.DragOver += OnRootDragOver;
            fe.Drop += OnRootDrop;
        }

        private void OnPreviewKeyDown(object sender, KeyRoutedEventArgs e)
        {
            bool ctrl = IsKeyDown(VirtualKey.Control);
            bool shift = IsKeyDown(VirtualKey.Shift);
            bool alt = IsKeyDown(VirtualKey.Menu);

            bool textInputFocused = IsTextInputFocused();
            if (textInputFocused && !ctrl && !alt && e.Key != VirtualKey.Escape)
            {
                return;
            }

            string normalized = NormalizeVirtualKey(e.Key);
            if (string.IsNullOrEmpty(normalized))
            {
                return;
            }

            var parts = new List<string>(4);
            if (ctrl) parts.Add("Ctrl");
            if (alt) parts.Add("Alt");
            if (shift) parts.Add("Shift");
            parts.Add(normalized);
            string shortcut = string.Join("+", parts);

            string json = JsonSerializer.Serialize(new
            {
                shortcut,
                key = normalized,
                ctrl,
                shift,
                alt,
                repeat = e.KeyStatus.WasKeyDown
            });

            DispatchNonBlocking(() =>
            {
                KeyShortcut?.Invoke(this, shortcut);
                KeyShortcutJson?.Invoke(this, json);
            });
        }

        private bool IsTextInputFocused()
        {
            try
            {
                if (_rootElement?.XamlRoot == null)
                {
                    return false;
                }

                object focused = FocusManager.GetFocusedElement(_rootElement.XamlRoot);
                return focused is TextBox or PasswordBox or RichEditBox or AutoSuggestBox;
            }
            catch
            {
                return false;
            }
        }

        private static bool IsKeyDown(VirtualKey key)
        {
            var state = InputKeyboardSource.GetKeyStateForCurrentThread(key);
            return (state & CoreVirtualKeyStates.Down) == CoreVirtualKeyStates.Down;
        }

        private static string NormalizeVirtualKey(VirtualKey key)
        {
            if (key >= VirtualKey.A && key <= VirtualKey.Z)
            {
                return "Key" + key.ToString();
            }

            if (key >= VirtualKey.Number0 && key <= VirtualKey.Number9)
            {
                return "Digit" + ((int)key - (int)VirtualKey.Number0);
            }

            if (key >= VirtualKey.F1 && key <= VirtualKey.F12)
            {
                return key.ToString();
            }

            return key switch
            {
                VirtualKey.Space => "Space",
                VirtualKey.Escape => "Escape",
                VirtualKey.Enter => "Enter",
                VirtualKey.Tab => "Tab",
                VirtualKey.Back => "Backspace",
                VirtualKey.Delete => "Delete",
                VirtualKey.Left => "ArrowLeft",
                VirtualKey.Right => "ArrowRight",
                VirtualKey.Up => "ArrowUp",
                VirtualKey.Down => "ArrowDown",
                VirtualKey.Home => "Home",
                VirtualKey.End => "End",
                VirtualKey.PageUp => "PageUp",
                VirtualKey.PageDown => "PageDown",
                (VirtualKey)0xB3 => "MediaPlayPause",
                (VirtualKey)0xB0 => "MediaTrackNext",
                (VirtualKey)0xB1 => "MediaTrackPrevious",
                (VirtualKey)0xB2 => "MediaStop",
                (VirtualKey)0xBB => "Equal",
                (VirtualKey)0xBD => "Minus",
                _ => string.Empty
            };
        }

        private void OnRootDragOver(object sender, DragEventArgs e)
        {
            if (e.DataView.Contains(StandardDataFormats.StorageItems))
            {
                e.AcceptedOperation = DataPackageOperation.Copy;
                e.Handled = true;
            }
        }

        private async void OnRootDrop(object sender, DragEventArgs e)
        {
            if (!e.DataView.Contains(StandardDataFormats.StorageItems))
            {
                return;
            }

            try
            {
                var items = await e.DataView.GetStorageItemsAsync();
                var paths = items
                    .Select(item => item.Path)
                    .Where(p => !string.IsNullOrWhiteSpace(p))
                    .ToArray();

                if (paths.Length > 0)
                {
                    string json = JsonSerializer.Serialize(paths);
                    DispatchNonBlocking(() => FilesOpened?.Invoke(this, json));
                }
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"External drop failed: {ex.Message}", nameof(DyadDesktopShell));
            }
        }

        #endregion

        #region Single-Instance Mutex & NamedPipe CLI Forwarding

        /// <summary>
        /// Acquires the single-instance lock. Returns true if this is the primary instance,
        /// or false after forwarding CLI arguments to the already-running primary instance.
        /// </summary>
        public bool InitializeSingleInstance()
        {
            if (IsSelfTestMode || _singleInstanceInitialized)
            {
                return true;
            }

            _singleInstanceInitialized = true;
            _singleInstanceMutex = new Mutex(initiallyOwned: true, name: SingleInstanceMutexName, out bool createdNew);
            if (!createdNew)
            {
                ForwardArgsToPrimaryInstance(Environment.GetCommandLineArgs());
                return false;
            }

            _pipeCts = new CancellationTokenSource();
            _ = Task.Run(() => RunSingleInstancePipeLoopAsync(_pipeCts.Token));
            return true;
        }

        public string ConsumeInitialFilesJson()
        {
            lock (_sync)
            {
                string json = JsonSerializer.Serialize(_initialFiles);
                _initialFiles.Clear();
                return json;
            }
        }

        private void CaptureCliArguments(string[] args)
        {
            if (args == null || args.Length <= 1)
            {
                return;
            }

            lock (_sync)
            {
                for (int i = 1; i < args.Length; i++)
                {
                    string arg = args[i];
                    if (string.IsNullOrWhiteSpace(arg) || arg.StartsWith("-"))
                    {
                        continue;
                    }
                    if (File.Exists(arg) || Directory.Exists(arg))
                    {
                        _initialFiles.Add(Path.GetFullPath(arg));
                    }
                }
            }
        }

        private static void ForwardArgsToPrimaryInstance(string[] args)
        {
            try
            {
                var files = new List<string>();
                if (args != null)
                {
                    for (int i = 1; i < args.Length; i++)
                    {
                        if (!string.IsNullOrWhiteSpace(args[i]) && !args[i].StartsWith("-"))
                        {
                            files.Add(args[i]);
                        }
                    }
                }

                using var client = new NamedPipeClientStream(".", SingleInstancePipeName, PipeDirection.Out);
                client.Connect(1500);
                byte[] payload = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(files));
                client.Write(payload, 0, payload.Length);
                client.Flush();
            }
            catch
            {
            }
        }

        private async Task RunSingleInstancePipeLoopAsync(CancellationToken ct)
        {
            while (!ct.IsCancellationRequested)
            {
                try
                {
                    using var server = new NamedPipeServerStream(
                        SingleInstancePipeName,
                        PipeDirection.In,
                        1,
                        PipeTransmissionMode.Byte,
                        PipeOptions.Asynchronous);

                    await server.WaitForConnectionAsync(ct).ConfigureAwait(false);
                    using var reader = new StreamReader(server, Encoding.UTF8);
                    string json = await reader.ReadToEndAsync(ct).ConfigureAwait(false);

                    DispatchNonBlocking(() =>
                    {
                        TrayShowRequested?.Invoke(this, EventArgs.Empty);
                        if (!string.IsNullOrWhiteSpace(json) && json != "[]")
                        {
                            FilesOpened?.Invoke(this, json);
                        }
                    });
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                catch
                {
                    await Task.Delay(500, ct).ConfigureAwait(false);
                }
            }
        }

        #endregion

        #region AppWindow Events & Win32 Subclass

        private void OnAppWindowChanged(AppWindow sender, AppWindowChangedEventArgs args)
        {
            if (!args.DidPositionChange && !args.DidSizeChange && !args.DidPresenterChange)
            {
                return;
            }

            if (_shutdown.IsClosing || _appWindow == null)
            {
                return;
            }

            if (args.DidPresenterChange || args.DidSizeChange)
            {
                ApplyNonClientRegions();
            }

            if (_lockPosition && _isCoverMode && _hwnd != IntPtr.Zero)
            {
                _hasLockedRect = GetWindowRect(_hwnd, out _lockedWindowRect);
            }

            _boundsDebounceTimer?.Dispose();
            _boundsDebounceTimer = new Timer(_ =>
            {
                if (_shutdown.IsClosing || _appWindow == null)
                {
                    return;
                }

                RunOnUiThread(() =>
                {
                    if (_shutdown.IsClosing || _appWindow == null)
                    {
                        return;
                    }

                    string json = GetWindowBoundsJson();
                    DispatchNonBlocking(() => BoundsChanged?.Invoke(this, json));
                });
            }, null, 300, Timeout.Infinite);
        }

        private void OnAppWindowClosing(AppWindow sender, AppWindowClosingEventArgs args)
        {
            _shutdown.HandleAppWindowClosing(
                args,
                _closeToTray,
                _trayVisible,
                Hide,
                hasBeforeCloseSubscribers: BeforeClose != null,
                dispatchBeforeClose: () => DispatchNonBlocking(() => BeforeClose?.Invoke(this, EventArgs.Empty)),
                _visibleWindow,
                _hwnd,
                _windowId,
                DetachAndClearWindowOnClose);
        }

        private void InstallSubclass()
        {
            if (_hwnd == IntPtr.Zero || _subclassInstalled)
            {
                return;
            }

            _wmTaskbarButtonCreated = RegisterWindowMessageW("TaskbarButtonCreated");
            _subclassProc = WindowSubclassProc;
            _subclassInstalled = SetWindowSubclass(_hwnd, _subclassProc, SubclassId, IntPtr.Zero);
        }

        private IntPtr WindowSubclassProc(IntPtr hWnd, uint uMsg, IntPtr wParam, IntPtr lParam, UIntPtr uIdSubclass, IntPtr dwRefData)
        {
            if (uMsg == WM_GETMINMAXINFO && lParam != IntPtr.Zero)
            {
                double scale = GetRasterizationScale();
                var mmi = Marshal.PtrToStructure<MINMAXINFO>(lParam);
                mmi.ptMinTrackSize.X = (int)Math.Round(_minWidthDip * scale);
                mmi.ptMinTrackSize.Y = (int)Math.Round(_minHeightDip * scale);
                if (_isCoverMode)
                {
                    mmi.ptMaxTrackSize.X = mmi.ptMinTrackSize.X;
                    mmi.ptMaxTrackSize.Y = mmi.ptMinTrackSize.Y;
                }
                Marshal.StructureToPtr(mmi, lParam, false);
                return IntPtr.Zero;
            }

            if (uMsg == WM_MOVING && _isCoverMode && _lockPosition && _hasLockedRect && lParam != IntPtr.Zero)
            {
                Marshal.StructureToPtr(_lockedWindowRect, lParam, false);
                return new IntPtr(1);
            }

            if (_chromeRegions.TryHandleMaxButtonMessage(hWnd, uMsg, wParam, ToggleMaximize, out IntPtr ncMaxResult))
            {
                return ncMaxResult;
            }

            if (uMsg == WM_SIZE && (int)wParam == SIZE_MINIMIZED && _minimizeToTray && _trayVisible)
            {
                Hide();
                return IntPtr.Zero;
            }

            if (uMsg == WM_APP_TRAY)
            {
                uint trayEvent = (uint)(lParam.ToInt64() & 0xFFFF);
                if (trayEvent == WM_LBUTTONUP || trayEvent == WM_LBUTTONDBLCLK)
                {
                    DispatchNonBlocking(() => TrayShowRequested?.Invoke(this, EventArgs.Empty));
                }
                else if (trayEvent == WM_RBUTTONUP || trayEvent == WM_CONTEXTMENU)
                {
                    ShowTrayContextMenu();
                }
                return IntPtr.Zero;
            }

            if (uMsg == WM_COMMAND)
            {
                int hi = (int)((wParam.ToInt64() >> 16) & 0xFFFF);
                uint id = (uint)(wParam.ToInt64() & 0xFFFF);
                if (hi == THBN_CLICKED)
                {
                    string cmd = id switch
                    {
                        ThumbarPrevId => "previous",
                        ThumbarPlayPauseId => "togglePlayPause",
                        ThumbarNextId => "next",
                        _ => null
                    };
                    if (cmd != null)
                    {
                        DispatchNonBlocking(() => MediaCommand?.Invoke(this, cmd));
                        return IntPtr.Zero;
                    }
                }
            }

            if (_wmTaskbarButtonCreated != 0 && uMsg == _wmTaskbarButtonCreated)
            {
                _thumbarAdded = false;
                UpdateTaskbarControls(_lastTaskbarIsPlaying, _lastPrevTip, _lastPlayPauseTip, _lastNextTip);
            }

            return DefSubclassProc(hWnd, uMsg, wParam, lParam);
        }

        #endregion

        #region Helpers & Cleanup

        private static void DispatchNonBlocking(Action action)
        {
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try
                {
                    action();
                }
                catch (Exception ex)
                {
                    DyadLogger.Warn($"Event dispatch error: {ex.Message}", nameof(DyadDesktopShell));
                }
            });
        }

        private static IntPtr? LoadAssetIcon(string fileName)
        {
            string[] candidates =
            {
                Path.Combine(AppContext.BaseDirectory, "Assets", fileName),
                Path.Combine(AppContext.BaseDirectory, "App_Resources", "Windows", "Assets", fileName)
            };

            foreach (string path in candidates)
            {
                if (File.Exists(path))
                {
                    IntPtr h = LoadImageW(IntPtr.Zero, path, IMAGE_ICON, 0, 0, LR_LOADFROMFILE | LR_DEFAULTSIZE);
                    if (h != IntPtr.Zero)
                    {
                        return h;
                    }
                }
            }

            return null;
        }

        private static void ReplaceIcon(ref IntPtr target, IntPtr next)
        {
            DestroyIconIfValid(ref target);
            target = next;
        }

        private static void DestroyIconIfValid(ref IntPtr icon)
        {
            if (icon != IntPtr.Zero)
            {
                DestroyIcon(icon);
                icon = IntPtr.Zero;
            }
        }

        private void DetachEvents()
        {
            if (_appWindow != null)
            {
                _appWindow.Changed -= OnAppWindowChanged;
                _appWindow.Closing -= OnAppWindowClosing;
            }

            if (_xamlRoot != null)
            {
                _xamlRoot.Changed -= OnXamlRootChanged;
                _xamlRoot = null;
            }

            if (_keyRoot != null)
            {
                _keyRoot.PreviewKeyDown -= OnPreviewKeyDown;
                _keyRoot = null;
            }

            if (_rootElement != null)
            {
                _rootElement.DragOver -= OnRootDragOver;
                _rootElement.Drop -= OnRootDrop;
            }

            if (_subclassInstalled && _hwnd != IntPtr.Zero && _subclassProc != null)
            {
                RemoveWindowSubclass(_hwnd, _subclassProc, SubclassId);
                _subclassInstalled = false;
            }
        }

        private void CleanupNativeResources()
        {
            try { RemoveTrayIcon(); } catch { }
            try { DestroyIconIfValid(ref _icoPrev); } catch { }
            try { DestroyIconIfValid(ref _icoPlay); } catch { }
            try { DestroyIconIfValid(ref _icoPause); } catch { }
            try { DestroyIconIfValid(ref _icoNext); } catch { }
            try { _boundsDebounceTimer?.Dispose(); } catch { }
            try { _pipeCts?.Cancel(); } catch { }
            try { _singleInstanceMutex?.Dispose(); } catch { }
        }

        public void Dispose()
        {
            if (_disposed)
            {
                return;
            }

            _disposed = true;
            _uiSettings.ColorValuesChanged -= OnUiSettingsColorValuesChanged;
            DetachEvents();
            CleanupNativeResources();
        }

        #endregion

        #region DTOs & Win32 P/Invoke

        private static readonly JsonSerializerOptions JsonOpts = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        };

        private sealed class WindowBoundsDto
        {
            public int? X { get; set; }
            public int? Y { get; set; }
            public int? Width { get; set; }
            public int? Height { get; set; }
            public bool? IsMaximized { get; set; }
        }

        private const int SW_HIDE = 0;
        private const int SW_RESTORE = 9;
        private const uint WM_CLOSE = 0x0010;
        private const uint IMAGE_ICON = 1;
        private const uint LR_LOADFROMFILE = 0x0010;
        private const uint LR_DEFAULTSIZE = 0x0040;

        private const uint NIM_ADD = 0x00000000;
        private const uint NIM_MODIFY = 0x00000001;
        private const uint NIM_DELETE = 0x00000002;
        private const uint NIF_MESSAGE = 0x00000001;
        private const uint NIF_ICON = 0x00000002;
        private const uint NIF_TIP = 0x00000004;

        private const uint MF_STRING = 0x00000000;
        private const uint MF_SEPARATOR = 0x00000800;
        private const uint TPM_RETURNCMD = 0x0100;
        private const uint TPM_RIGHTBUTTON = 0x0002;
        private const uint TPM_BOTTOMALIGN = 0x0020;

        private const uint THB_ICON = 0x0002;
        private const uint THB_TOOLTIP = 0x0004;
        private const uint THB_FLAGS = 0x0008;
        private const uint THBF_ENABLED = 0x0000;

        private delegate IntPtr SUBCLASSPROC(IntPtr hWnd, uint uMsg, IntPtr wParam, IntPtr lParam, UIntPtr uIdSubclass, IntPtr dwRefData);

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT { public int X; public int Y; }

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct WINDOWPOS
        {
            public IntPtr hwnd;
            public IntPtr hwndInsertAfter;
            public int x;
            public int y;
            public int cx;
            public int cy;
            public uint flags;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MINMAXINFO
        {
            public POINT ptReserved;
            public POINT ptMaxSize;
            public POINT ptMaxPosition;
            public POINT ptMinTrackSize;
            public POINT ptMaxTrackSize;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct NOTIFYICONDATAW
        {
            public uint cbSize;
            public IntPtr hWnd;
            public uint uID;
            public uint uFlags;
            public uint uCallbackMessage;
            public IntPtr hIcon;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szTip;
            public uint dwState;
            public uint dwStateMask;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string szInfo;
            public uint uTimeoutOrVersion;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string szInfoTitle;
            public uint dwInfoFlags;
            public Guid guidItem;
            public IntPtr hBalloonIcon;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode, Pack = 8)]
        private struct THUMBBUTTON
        {
            public uint dwMask;
            public uint iId;
            public uint iBitmap;
            public IntPtr hIcon;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szTip;
            public uint dwFlags;
        }

        [ComImport]
        [Guid("56FDF344-FD6D-11d0-958A-006097C9A090")]
        private class TaskbarListCom { }

        [ComImport]
        [Guid("EA1AFB91-9E28-4B86-90E9-9E9F8A5EEFAF")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ITaskbarList3
        {
            void HrInit();
            void AddTab(IntPtr hwnd);
            void DeleteTab(IntPtr hwnd);
            void ActivateTab(IntPtr hwnd);
            void SetActiveAlt(IntPtr hwnd);
            void MarkFullscreenWindow(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool fFullscreen);
            void SetProgressValue(IntPtr hwnd, ulong ullCompleted, ulong ullTotal);
            void SetProgressState(IntPtr hwnd, int tbpFlags);
            void RegisterTab(IntPtr hwndTab, IntPtr hwndMDI);
            void UnregisterTab(IntPtr hwndTab);
            void SetTabOrder(IntPtr hwndTab, IntPtr hwndInsertBefore);
            void SetTabActive(IntPtr hwndTab, IntPtr hwndMDI, uint dwReserved);
            [PreserveSig] int ThumbBarAddButtons(IntPtr hwnd, uint cButtons, [MarshalAs(UnmanagedType.LPArray)] THUMBBUTTON[] pButtons);
            [PreserveSig] int ThumbBarUpdateButtons(IntPtr hwnd, uint cButtons, [MarshalAs(UnmanagedType.LPArray)] THUMBBUTTON[] pButtons);
            void ThumbBarSetImageList(IntPtr hwnd, IntPtr himl);
            void SetOverlayIcon(IntPtr hwnd, IntPtr hIcon, [MarshalAs(UnmanagedType.LPWStr)] string pszDescription);
            void SetThumbnailTooltip(IntPtr hwnd, [MarshalAs(UnmanagedType.LPWStr)] string pszTip);
            void SetThumbnailClip(IntPtr hwnd, IntPtr prcClip);
        }

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        private static extern int SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string AppID);

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool Shell_NotifyIconW(uint dwMessage, ref NOTIFYICONDATAW lpData);

        [DllImport("comctl32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetWindowSubclass(IntPtr hWnd, SUBCLASSPROC pfnSubclass, UIntPtr uIdSubclass, IntPtr dwRefData);

        [DllImport("comctl32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool RemoveWindowSubclass(IntPtr hWnd, SUBCLASSPROC pfnSubclass, UIntPtr uIdSubclass);

        [DllImport("comctl32.dll")]
        private static extern IntPtr DefSubclassProc(IntPtr hWnd, uint uMsg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
        private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
        private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        private static extern uint GetDpiForWindow(IntPtr hwnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern uint RegisterWindowMessageW([MarshalAs(UnmanagedType.LPWStr)] string lpString);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr LoadImageW(IntPtr hInst, [MarshalAs(UnmanagedType.LPWStr)] string name, uint type, int cx, int cy, uint fuLoad);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DestroyIcon(IntPtr hIcon);

        [DllImport("user32.dll")]
        private static extern IntPtr CreatePopupMenu();

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool AppendMenuW(IntPtr hMenu, uint uFlags, UIntPtr uIDNewItem, [MarshalAs(UnmanagedType.LPWStr)] string lpNewItem);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DestroyMenu(IntPtr hMenu);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll")]
        private static extern uint TrackPopupMenuEx(IntPtr hmenu, uint fuFlags, int x, int y, IntPtr hwnd, IntPtr lptpm);

        #endregion
    }
}
