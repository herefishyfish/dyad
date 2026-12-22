<#
.SYNOPSIS
    Cross-compiles crates/dyad-core for Android (x86_64 + aarch64) using the installed Android NDK
    and copies libdyad_core.so into apps/mobile/App_Resources/Android/src/main/jniLibs/{x86_64,arm64-v8a}/.
.PARAMETER Profile
    Cargo build profile: 'release' (default) or 'debug'.
.PARAMETER ApiLevel
    Android NDK API level (default: 26, required for AAudio / cpal 0.18).
.PARAMETER Targets
    Subset of Rust Android targets to build (default: x86_64-linux-android, aarch64-linux-android).
#>
[CmdletBinding()]
param(
    [ValidateSet('release', 'debug')]
    [string]$Profile = 'release',

    [int]$ApiLevel = 26,

    [string[]]$Targets = @('x86_64-linux-android', 'aarch64-linux-android')
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$crateManifest = Join-Path $repoRoot 'crates\dyad-core\Cargo.toml'
$targetRoot = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { Join-Path $repoRoot 'crates\target' }
$jniLibsRoot = Join-Path $repoRoot 'apps\mobile\App_Resources\Android\src\main\jniLibs'

if (-not (Test-Path $crateManifest)) {
    throw "Could not find dyad-core Cargo.toml at $crateManifest"
}

# 1. Auto-detect Android SDK & highest installed NDK
$sdkRoot = $env:ANDROID_HOME
if (-not $sdkRoot -or -not (Test-Path $sdkRoot)) {
    $sdkRoot = $env:ANDROID_SDK_ROOT
}
if (-not $sdkRoot -or -not (Test-Path $sdkRoot)) {
    $defaultSdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
    if (Test-Path $defaultSdk) {
        $sdkRoot = $defaultSdk
    }
}
if (-not $sdkRoot -or -not (Test-Path $sdkRoot)) {
    throw "Android SDK not found. Set ANDROID_HOME or ANDROID_SDK_ROOT."
}

$ndkParent = Join-Path $sdkRoot 'ndk'
if (-not (Test-Path $ndkParent)) {
    throw "Android NDK directory not found at $ndkParent"
}

$ndkDirs = Get-ChildItem -Path $ndkParent -Directory | Sort-Object {
    try { [version]$_.Name } catch { [version]'0.0.0.0' }
} -Descending

if (-not $ndkDirs -or $ndkDirs.Count -eq 0) {
    throw "No installed Android NDK versions found under $ndkParent"
}

$ndkRoot = $ndkDirs[0].FullName
$llvmBin = Join-Path $ndkRoot 'toolchains\llvm\prebuilt\windows-x86_64\bin'
$sysrootLibRoot = Join-Path $ndkRoot 'toolchains\llvm\prebuilt\windows-x86_64\sysroot\usr\lib'

if (-not (Test-Path $llvmBin)) {
    throw "NDK LLVM toolchain bin directory not found at $llvmBin"
}

$arTool = Join-Path $llvmBin 'llvm-ar.exe'
$ranlibTool = Join-Path $llvmBin 'llvm-ranlib.exe'
$readelfTool = Join-Path $llvmBin 'llvm-readelf.exe'
if (-not (Test-Path $arTool)) {
    throw "llvm-ar.exe not found at $arTool"
}

Write-Host "[build-rust-android] Using Android NDK: $($ndkDirs[0].Name) ($ndkRoot)" -ForegroundColor Cyan
Write-Host "[build-rust-android] API Level: $ApiLevel | Profile: $Profile" -ForegroundColor Cyan

# Ensure rustup targets are installed
$installedTargets = (& rustup target list --installed) | ForEach-Object { $_.Trim() }

$targetMap = @{
    'x86_64-linux-android' = @{
        Abi = 'x86_64'
        ClangPrefix = "x86_64-linux-android$ApiLevel"
        CargoEnvSuffix = 'X86_64_LINUX_ANDROID'
        CcEnvSuffix = 'x86_64_linux_android'
        SysrootTriple = 'x86_64-linux-android'
    }
    'aarch64-linux-android' = @{
        Abi = 'arm64-v8a'
        ClangPrefix = "aarch64-linux-android$ApiLevel"
        CargoEnvSuffix = 'AARCH64_LINUX_ANDROID'
        CcEnvSuffix = 'aarch64_linux_android'
        SysrootTriple = 'aarch64-linux-android'
    }
}

foreach ($triple in $Targets) {
    if (-not $targetMap.ContainsKey($triple)) {
        throw "Unsupported Android Rust target: $triple"
    }
    if ($installedTargets -notcontains $triple) {
        Write-Host "[build-rust-android] Installing missing rustup target $triple..." -ForegroundColor Yellow
        & rustup target add $triple
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to install rustup target $triple"
        }
    }

    $cfg = $targetMap[$triple]
    $clangCmd = Join-Path $llvmBin "$($cfg.ClangPrefix)-clang.cmd"
    $clangxxCmd = Join-Path $llvmBin "$($cfg.ClangPrefix)-clang++.cmd"
    if (-not (Test-Path $clangCmd)) {
        throw "NDK clang wrapper not found at $clangCmd (try another -ApiLevel)"
    }

    # Configure Cargo linker and cc-rs (for bundled rusqlite / sqlite3 C amalgamation)
    $linkerVar = "CARGO_TARGET_$($cfg.CargoEnvSuffix)_LINKER"
    $arCargoVar = "CARGO_TARGET_$($cfg.CargoEnvSuffix)_AR"
    $ccVar = "CC_$($cfg.CcEnvSuffix)"
    $cxxVar = "CXX_$($cfg.CcEnvSuffix)"
    $arCcVar = "AR_$($cfg.CcEnvSuffix)"
    $ranlibVar = "RANLIB_$($cfg.CcEnvSuffix)"

    [Environment]::SetEnvironmentVariable($linkerVar, $clangCmd, 'Process')
    [Environment]::SetEnvironmentVariable($arCargoVar, $arTool, 'Process')
    [Environment]::SetEnvironmentVariable($ccVar, $clangCmd, 'Process')
    [Environment]::SetEnvironmentVariable($cxxVar, $clangxxCmd, 'Process')
    [Environment]::SetEnvironmentVariable($arCcVar, $arTool, 'Process')
    if (Test-Path $ranlibTool) {
        [Environment]::SetEnvironmentVariable($ranlibVar, $ranlibTool, 'Process')
    }
    [Environment]::SetEnvironmentVariable('ANDROID_NDK_HOME', $ndkRoot, 'Process')
    [Environment]::SetEnvironmentVariable('ANDROID_NDK_ROOT', $ndkRoot, 'Process')

    Write-Host "[build-rust-android] Building dyad-core for $triple ($($cfg.Abi))..." -ForegroundColor Green
    $cargoArgs = @('build', '--manifest-path', $crateManifest, '--target', $triple)
    if ($Profile -eq 'release') {
        $cargoArgs += '--release'
    }

    & cargo @cargoArgs
    if ($LASTEXITCODE -ne 0) {
        throw "cargo build failed for $triple (exit code $LASTEXITCODE)"
    }

    $soSource = Join-Path $targetRoot "$triple\$Profile\libdyad_core.so"
    if (-not (Test-Path $soSource)) {
        throw "Expected compiled shared library not found at $soSource"
    }

    $abiDir = Join-Path $jniLibsRoot $cfg.Abi
    New-Item -ItemType Directory -Force -Path $abiDir | Out-Null

    $soDest = Join-Path $abiDir 'libdyad_core.so'
    Copy-Item -Path $soSource -Destination $soDest -Force

    # Check if libc++_shared.so is dynamically needed (e.g. if Oboe or C++ deps are enabled)
    $needsLibcxx = $false
    if (Test-Path $readelfTool) {
        $needed = & $readelfTool -d $soDest 2>&1 | Out-String
        if ($needed -match 'libc\+\+_shared\.so') {
            $needsLibcxx = $true
        }
    }
    if ($needsLibcxx) {
        $libcxxSrc = Join-Path $sysrootLibRoot "$($cfg.SysrootTriple)\libc++_shared.so"
        if (Test-Path $libcxxSrc) {
            Copy-Item -Path $libcxxSrc -Destination (Join-Path $abiDir 'libc++_shared.so') -Force
            Write-Host "[build-rust-android] Copied libc++_shared.so -> $abiDir" -ForegroundColor DarkCyan
        }
    }

    $sizeMb = [Math]::Round((Get-Item $soDest).Length / 1MB, 2)
    Write-Host "[build-rust-android] Ready: $soDest ($sizeMb MB)" -ForegroundColor Cyan
}

Write-Host "[build-rust-android] All Android JNI libraries built successfully!" -ForegroundColor Green
