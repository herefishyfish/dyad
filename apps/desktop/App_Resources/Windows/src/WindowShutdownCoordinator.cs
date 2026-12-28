using System;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.UI;
using Microsoft.UI.Xaml;
using Microsoft.UI.Windowing;

namespace Dyad.Native
{
    /// <summary>
    /// Coordinates single-shot, crash-free WinUI 3 window close and native bridge teardown:
    /// - Single atomic closing latch prevents double BeforeClose or duplicate teardown
    /// - Closes visible Window via Window.Close() / WM_CLOSE (never AppWindow.Destroy(), which throws 0xC000027B)
    /// - Prefers NativeScriptHost.AppHost.RequestShutdown() when present, falling back to MainWindow.Close() + Application.Exit()
    /// - Arms a bounded fallback exit timer BEFORE teardown so a hung bridge can never strand the process
    /// </summary>
    internal sealed class WindowShutdownCoordinator
    {
        private const uint WM_CLOSE = 0x0010;
        private const int ForcedExitDelayMs = 1500;

        private int _closing;
        private int _beforeCloseDispatched;
        private int _fallbackArmed;

        public bool IsClosing => Volatile.Read(ref _closing) != 0;

        public void HandleAppWindowClosing(
            AppWindowClosingEventArgs args,
            bool closeToTray,
            bool trayVisible,
            Action hideWindow,
            bool hasBeforeCloseSubscribers,
            Action dispatchBeforeClose,
            Window visibleWindow,
            IntPtr visibleHwnd,
            WindowId visibleWindowId,
            Action detachAndClearWindow)
        {
            if (IsClosing)
            {
                detachAndClearWindow();
                return;
            }

            if (closeToTray && trayVisible)
            {
                args.Cancel = true;
                hideWindow();
                return;
            }

            if (hasBeforeCloseSubscribers)
            {
                args.Cancel = true;
                if (Interlocked.Exchange(ref _beforeCloseDispatched, 1) == 0)
                {
                    dispatchBeforeClose();
                }
                return;
            }

            if (Interlocked.Exchange(ref _closing, 1) == 0)
            {
                ExecuteShutdownOnUiThread(
                    closeVisibleWindow: false,
                    visibleWindow,
                    visibleHwnd,
                    visibleWindowId,
                    detachAndClearWindow);
            }
        }

        public void ConfirmClose(
            Microsoft.UI.Dispatching.DispatcherQueue dispatcherQueue,
            Window visibleWindow,
            IntPtr visibleHwnd,
            WindowId visibleWindowId,
            Action detachAndClearWindow)
        {
            if (Interlocked.Exchange(ref _closing, 1) != 0)
            {
                return;
            }

            // Arm the safety-net exit timer before any potentially blocking teardown begins.
            ArmWinUiExitFallback();

            // Always enqueue onto the UI dispatcher so V8 unwinds before window/runtime teardown,
            // and never execute WinUI-affine code off the UI thread.
            if (dispatcherQueue != null)
            {
                if (dispatcherQueue.TryEnqueue(
                    Microsoft.UI.Dispatching.DispatcherQueuePriority.Normal,
                    () => ExecuteShutdownOnUiThread(
                        closeVisibleWindow: true,
                        visibleWindow,
                        visibleHwnd,
                        visibleWindowId,
                        detachAndClearWindow)))
                {
                    return;
                }

                DyadLogger.Warn(
                    "ConfirmClose: DispatcherQueue.TryEnqueue returned false; falling back to non-UI teardown + WM_CLOSE.",
                    nameof(WindowShutdownCoordinator));
            }
            else if (Microsoft.UI.Dispatching.DispatcherQueue.GetForCurrentThread() != null)
            {
                ExecuteShutdownOnUiThread(
                    closeVisibleWindow: true,
                    visibleWindow,
                    visibleHwnd,
                    visibleWindowId,
                    detachAndClearWindow);
                return;
            }
            else
            {
                DyadLogger.Warn(
                    "ConfirmClose: UI DispatcherQueue unavailable on non-UI thread; skipping WinUI calls and posting WM_CLOSE.",
                    nameof(WindowShutdownCoordinator));
            }

            DisposeNativeBridges();
            if (visibleHwnd != IntPtr.Zero)
            {
                PostMessage(visibleHwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
            }
        }

        private void ExecuteShutdownOnUiThread(
            bool closeVisibleWindow,
            Window visibleWindow,
            IntPtr visibleHwnd,
            WindowId visibleWindowId,
            Action detachAndClearWindow)
        {
            ArmWinUiExitFallback();
            detachAndClearWindow();
            DisposeNativeBridges();

            if (closeVisibleWindow)
            {
                if (visibleWindow != null)
                {
                    try
                    {
                        visibleWindow.Close();
                    }
                    catch (Exception ex)
                    {
                        DyadLogger.Warn($"Visible Window.Close() failed: {ex.Message}", nameof(WindowShutdownCoordinator));
                        if (visibleHwnd != IntPtr.Zero)
                        {
                            PostMessage(visibleHwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                        }
                    }
                }
                else if (visibleHwnd != IntPtr.Zero)
                {
                    PostMessage(visibleHwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                }
            }

            if (TryRequestNativeScriptHostShutdown())
            {
                return;
            }

            CloseHiddenHostWindow(visibleWindowId);

            try
            {
                Application.Current?.Exit();
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"Application.Current.Exit() failed: {ex.Message}", nameof(WindowShutdownCoordinator));
            }
        }

        private static void DisposeNativeBridges()
        {
            try { DyadDiscordRpc.DisposeIfCreated(); } catch (Exception ex) { DyadLogger.Warn($"DyadDiscordRpc dispose error: {ex.Message}", nameof(WindowShutdownCoordinator)); }
            try { DyadAudioBridge.DisposeIfCreated(); } catch (Exception ex) { DyadLogger.Warn($"DyadAudioBridge dispose error: {ex.Message}", nameof(WindowShutdownCoordinator)); }
            try { DyadDatabaseBridge.DisposeIfCreated(); } catch (Exception ex) { DyadLogger.Warn($"DyadDatabaseBridge dispose error: {ex.Message}", nameof(WindowShutdownCoordinator)); }
            try { DyadLogger.Flush(); } catch { }
        }

        private static bool TryRequestNativeScriptHostShutdown()
        {
            try
            {
                Type hostType = Type.GetType("NativeScriptHost.AppHost", throwOnError: false);
                if (hostType == null)
                {
                    foreach (Assembly asm in AppDomain.CurrentDomain.GetAssemblies())
                    {
                        hostType = asm.GetType("NativeScriptHost.AppHost", throwOnError: false);
                        if (hostType != null)
                        {
                            break;
                        }
                    }
                }

                MethodInfo method = hostType?.GetMethod(
                    "RequestShutdown",
                    BindingFlags.Public | BindingFlags.Static,
                    binder: null,
                    types: Type.EmptyTypes,
                    modifiers: null);
                if (method == null)
                {
                    return false;
                }

                method.Invoke(null, null);
                return true;
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"NativeScriptHost.AppHost.RequestShutdown reflection failed: {ex.Message}", nameof(WindowShutdownCoordinator));
                return false;
            }
        }

        private static void CloseHiddenHostWindow(WindowId visibleWindowId)
        {
            // Older NativeScript Windows hosts keep a hidden, unactivated App.MainWindow whose Closed
            // handler runs RuntimeHost.Dispose() + PostQuitMessage(0); closing it triggers clean exit.
            try
            {
                var app = Application.Current;
                var prop = app?.GetType().GetProperty("MainWindow");
                if (prop?.GetValue(app) is Window hostWindow && hostWindow.AppWindow?.Id != visibleWindowId)
                {
                    hostWindow.Close();
                }
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"CloseHiddenHostWindow reflection failed: {ex.Message}", nameof(WindowShutdownCoordinator));
            }
        }

        private void ArmWinUiExitFallback()
        {
            if (Interlocked.Exchange(ref _fallbackArmed, 1) != 0)
            {
                return;
            }

            var thread = new Thread(() =>
            {
                Thread.Sleep(ForcedExitDelayMs);
                DyadLogger.Warn(
                    $"WinUI shutdown did not complete within {ForcedExitDelayMs}ms; forcing process exit.",
                    nameof(WindowShutdownCoordinator));
                try { DyadLogger.Flush(); } catch { }
                Environment.Exit(0);
            })
            {
                IsBackground = true,
                Name = "Dyad.ShutdownFallback"
            };
            thread.Start();
        }

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
    }
}
