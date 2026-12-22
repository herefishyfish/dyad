using System;
using System.Runtime.InteropServices;

namespace Dyad.Native
{
    /// <summary>
    /// Minimal native C# bridge entry proving App_Resources/Windows/src/*.cs compilation
    /// and JS -> .NET interop in the WinUI 3 host.
    /// </summary>
    public static class DyadPlatformInfo
    {
        public static string GetRuntimeSummary()
        {
            return $"WinUI 3 · .NET {Environment.Version.Major}.{Environment.Version.Minor} ({RuntimeInformation.ProcessArchitecture})";
        }
    }
}
