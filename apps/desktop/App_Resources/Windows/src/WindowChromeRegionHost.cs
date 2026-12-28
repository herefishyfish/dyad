using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.UI;
using Microsoft.UI.Input;
using Microsoft.UI.Windowing;
using Windows.Graphics;

namespace Dyad.Native
{
    internal sealed class NonClientRegionsDip
    {
        public static readonly NonClientRegionsDip Empty = new NonClientRegionsDip(
            Array.Empty<ChromeRectDip>(),
            Array.Empty<ChromeRectDip>(),
            Array.Empty<ChromeRectDip>());

        public ChromeRectDip[] Drag { get; }
        public ChromeRectDip[] Passthrough { get; }
        public ChromeRectDip[] Maximize { get; }

        public NonClientRegionsDip(ChromeRectDip[] drag, ChromeRectDip[] passthrough, ChromeRectDip[] maximize)
        {
            Drag = drag ?? Array.Empty<ChromeRectDip>();
            Passthrough = passthrough ?? Array.Empty<ChromeRectDip>();
            Maximize = maximize ?? Array.Empty<ChromeRectDip>();
        }
    }

    internal sealed class ChromeRectDip
    {
        public double X { get; set; }
        public double Y { get; set; }
        public double Width { get; set; }
        public double Height { get; set; }
    }

    /// <summary>
    /// Owns immutable DIP non-client chrome region snapshots, physical-pixel scaling with top resize-border
    /// preservation, InputNonClientPointerSource application, and Windows 11 Snap Layouts HTMAXBUTTON state.
    /// </summary>
    internal sealed class WindowChromeRegionHost
    {
        private const int TopResizeBorderDip = 6;

        private const uint WM_ACTIVATE = 0x0006;
        private const uint WM_NCLBUTTONDOWN = 0x00A1;
        private const uint WM_NCLBUTTONUP = 0x00A2;
        private const uint WM_LBUTTONUP = 0x0202;
        private const uint WM_CAPTURECHANGED = 0x0215;
        private const uint WM_NCMOUSELEAVE = 0x02A2;
        private const int HTMAXBUTTON = 9;
        private const uint TME_LEAVE = 0x00000002;
        private const uint TME_NONCLIENT = 0x00000010;

        private static readonly JsonSerializerOptions JsonOpts = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        };

        private volatile NonClientRegionsDip _regions = NonClientRegionsDip.Empty;
        private bool _ncMaxButtonPressed;

        public void SetRegionsJson(string dragRectsJson, string passthroughRectsJson, string maximizeRectsJson)
        {
            _regions = new NonClientRegionsDip(
                ParseRects(dragRectsJson),
                ParseRects(passthroughRectsJson),
                ParseRects(maximizeRectsJson));
        }

        public void ResetPointerState()
        {
            _ncMaxButtonPressed = false;
        }

        public void Clear(WindowId windowId)
        {
            try
            {
                var nonClient = InputNonClientPointerSource.GetForWindowId(windowId);
                nonClient.ClearRegionRects(NonClientRegionKind.Passthrough);
                nonClient.ClearRegionRects(NonClientRegionKind.Maximize);
                nonClient.ClearRegionRects(NonClientRegionKind.Caption);
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"ClearNonClientRegions failed: {ex.Message}", nameof(WindowChromeRegionHost));
            }
        }

        public void Apply(
            AppWindow appWindow,
            WindowId windowId,
            double scale,
            bool useSystemTitleBar,
            bool isCoverMode,
            bool lockPosition)
        {
            if (appWindow == null || !AppWindowTitleBar.IsCustomizationSupported())
            {
                return;
            }

            if (useSystemTitleBar)
            {
                Clear(windowId);
                return;
            }

            NonClientRegionsDip snapshot = _regions;
            var overlapped = appWindow.Presenter as OverlappedPresenter;
            bool isMaximized = overlapped != null && overlapped.State == OverlappedPresenterState.Maximized;
            bool preserveTopResizeBorder = !isCoverMode && !isMaximized && overlapped != null && overlapped.IsResizable;
            double topInsetDip = preserveTopResizeBorder ? TopResizeBorderDip : 0.0;

            bool dragDisabled = isCoverMode && lockPosition;
            RectInt32[] dragRects = dragDisabled
                ? Array.Empty<RectInt32>()
                : ScaleRects(snapshot.Drag, scale, topInsetDip);

            // Passing an empty array to SetDragRectangles reverts to WinUI's default full-width drag bar;
            // a zero-sized rect disables dragging while overlays or locked cover mode are active.
            appWindow.TitleBar.SetDragRectangles(
                dragRects.Length > 0 ? dragRects : new[] { new RectInt32(0, 0, 0, 0) });

            try
            {
                var nonClient = InputNonClientPointerSource.GetForWindowId(windowId);

                // Apply topInsetDip to passthrough rects as well so the top 6 DIP resize border remains
                // active across the entire top edge when the window is restored.
                RectInt32[] passRects = ScaleRects(snapshot.Passthrough, scale, topInsetDip);
                if (passRects.Length > 0)
                {
                    nonClient.SetRegionRects(NonClientRegionKind.Passthrough, passRects);
                }
                else
                {
                    nonClient.ClearRegionRects(NonClientRegionKind.Passthrough);
                }

                bool canSnapMaximize = !isCoverMode && overlapped != null && overlapped.IsMaximizable;
                RectInt32[] maxRects = canSnapMaximize
                    ? ScaleRects(snapshot.Maximize, scale, topInsetDip)
                    : Array.Empty<RectInt32>();
                if (maxRects.Length > 0)
                {
                    nonClient.SetRegionRects(NonClientRegionKind.Maximize, maxRects);
                }
                else
                {
                    nonClient.ClearRegionRects(NonClientRegionKind.Maximize);
                }
            }
            catch (Exception ex)
            {
                DyadLogger.Warn($"ApplyNonClientRegions failed: {ex.Message}", nameof(WindowChromeRegionHost));
            }
        }

        public bool TryHandleMaxButtonMessage(
            IntPtr hWnd,
            uint uMsg,
            IntPtr wParam,
            Action toggleMaximize,
            out IntPtr result)
        {
            if (uMsg == WM_NCLBUTTONDOWN)
            {
                if ((int)wParam == HTMAXBUTTON)
                {
                    _ncMaxButtonPressed = true;
                    TrackNonClientLeave(hWnd);
                    result = IntPtr.Zero;
                    return true;
                }

                _ncMaxButtonPressed = false;
                result = IntPtr.Zero;
                return false;
            }

            if (uMsg == WM_NCLBUTTONUP)
            {
                if ((int)wParam == HTMAXBUTTON && _ncMaxButtonPressed)
                {
                    _ncMaxButtonPressed = false;
                    toggleMaximize();
                    result = IntPtr.Zero;
                    return true;
                }

                _ncMaxButtonPressed = false;
                result = IntPtr.Zero;
                return false;
            }

            if (uMsg == WM_NCMOUSELEAVE || uMsg == WM_CAPTURECHANGED || uMsg == WM_LBUTTONUP || uMsg == WM_ACTIVATE)
            {
                _ncMaxButtonPressed = false;
            }

            result = IntPtr.Zero;
            return false;
        }

        private static void TrackNonClientLeave(IntPtr hWnd)
        {
            if (hWnd == IntPtr.Zero)
            {
                return;
            }

            var tme = new TRACKMOUSEEVENT
            {
                cbSize = (uint)Marshal.SizeOf<TRACKMOUSEEVENT>(),
                dwFlags = TME_NONCLIENT | TME_LEAVE,
                hwndTrack = hWnd,
                dwHoverTime = 0
            };
            TrackMouseEvent(ref tme);
        }

        private static ChromeRectDip[] ParseRects(string json)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                return Array.Empty<ChromeRectDip>();
            }

            try
            {
                return JsonSerializer.Deserialize<ChromeRectDip[]>(json, JsonOpts) ?? Array.Empty<ChromeRectDip>();
            }
            catch
            {
                return Array.Empty<ChromeRectDip>();
            }
        }

        internal static RectInt32[] ScaleRects(ChromeRectDip[] dtos, double scale, double topInsetDip)
        {
            if (dtos == null || dtos.Length == 0)
            {
                return Array.Empty<RectInt32>();
            }

            var list = new List<RectInt32>(dtos.Length);
            foreach (var r in dtos)
            {
                if (r == null)
                {
                    continue;
                }

                double y = r.Y;
                double height = r.Height;
                if (topInsetDip > 0 && y < topInsetDip)
                {
                    double trim = topInsetDip - y;
                    y = topInsetDip;
                    height -= trim;
                }

                int pxW = (int)Math.Round(r.Width * scale);
                int pxH = (int)Math.Round(height * scale);
                if (pxW <= 0 || pxH <= 0)
                {
                    continue;
                }

                list.Add(new RectInt32(
                    (int)Math.Round(r.X * scale),
                    (int)Math.Round(y * scale),
                    pxW,
                    pxH
                ));
            }
            return list.ToArray();
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct TRACKMOUSEEVENT
        {
            public uint cbSize;
            public uint dwFlags;
            public IntPtr hwndTrack;
            public uint dwHoverTime;
        }

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool TrackMouseEvent(ref TRACKMOUSEEVENT lpEventTrack);
    }
}
