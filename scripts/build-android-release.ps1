<#
.SYNOPSIS
    Builds a signed Android release APK for Dyad Mobile (defaults to a lean arm64-v8a APK).
.DESCRIPTION
    Auto-generates a local release keystore at $env:USERPROFILE\.dyad\dyad-release.keystore
    (outside the git repository) if it does not yet exist, then invokes NativeScript Android
    release build with ABI filtering via -PdyadAbi / ORG_GRADLE_PROJECT_dyadAbi.
.PARAMETER Abi
    Target Android ABI filter (default: 'arm64-v8a'). Pass '' or 'all' to build all ABIs.
.PARAMETER KeystorePath
    Path to the Android release keystore (default: $env:USERPROFILE\.dyad\dyad-release.keystore).
.PARAMETER KeystorePassword
    Password for the keystore (default: $env:DYAD_KEYSTORE_PASSWORD or local default).
.PARAMETER KeyAlias
    Key alias inside the keystore (default: 'dyad').
.PARAMETER KeyAliasPassword
    Password for the key alias (default: $env:DYAD_KEY_ALIAS_PASSWORD or $KeystorePassword).
#>
[CmdletBinding()]
param(
    [string]$Abi = 'arm64-v8a',

    [string]$KeystorePath = (Join-Path $env:USERPROFILE '.dyad\dyad-release.keystore'),

    [string]$KeystorePassword = '',

    [string]$KeyAlias = 'dyad',

    [string]$KeyAliasPassword = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$mobileDir = Join-Path $repoRoot 'apps\mobile'

if (-not (Test-Path $mobileDir)) {
    throw "Could not find mobile app directory at $mobileDir"
}

if (-not $KeystorePassword) {
    $KeystorePassword = if ($env:DYAD_KEYSTORE_PASSWORD) { $env:DYAD_KEYSTORE_PASSWORD } else { 'dyad-local-release' }
}
if (-not $KeyAliasPassword) {
    $KeyAliasPassword = if ($env:DYAD_KEY_ALIAS_PASSWORD) { $env:DYAD_KEY_ALIAS_PASSWORD } else { $KeystorePassword }
}

function Resolve-KeytoolPath {
    $fromPath = Get-Command keytool -ErrorAction SilentlyContinue
    if ($fromPath) {
        return $fromPath.Source
    }
    $candidates = @()
    if ($env:JAVA_HOME) {
        $candidates += (Join-Path $env:JAVA_HOME 'bin\keytool.exe')
    }
    $candidates += @(
        'C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe',
        'C:\Program Files\Eclipse Adoptium\jdk-17*\bin\keytool.exe',
        'C:\Program Files\Java\jdk-17*\bin\keytool.exe'
    )
    foreach ($pattern in $candidates) {
        $matches = Get-Item -Path $pattern -ErrorAction SilentlyContinue
        if ($matches) {
            return $matches[0].FullName
        }
    }
    throw "keytool not found. Install JDK 17+ or ensure JAVA_HOME/PATH includes keytool."
}

# 1. Ensure local release keystore exists outside the git repo
$keystoreFullPath = [System.IO.Path]::GetFullPath($KeystorePath)
if ($keystoreFullPath.StartsWith([System.IO.Path]::GetFullPath($repoRoot), [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to create/use release keystore inside the git repository: $keystoreFullPath"
}

if (-not (Test-Path $keystoreFullPath)) {
    $keystoreDir = Split-Path -Parent $keystoreFullPath
    if (-not (Test-Path $keystoreDir)) {
        New-Item -ItemType Directory -Force -Path $keystoreDir | Out-Null
    }
    $keytool = Resolve-KeytoolPath
    Write-Host "[build-android-release] Generating local release keystore at $keystoreFullPath..." -ForegroundColor Cyan
    & $keytool -genkeypair `
        -v `
        -storetype PKCS12 `
        -keystore $keystoreFullPath `
        -alias $KeyAlias `
        -keyalg RSA `
        -keysize 2048 `
        -validity 10000 `
        -storepass $KeystorePassword `
        -keypass $KeyAliasPassword `
        -dname "CN=Dyad Mobile, OU=Local Build, O=Dyad, L=Local, ST=Local, C=US"
    if ($LASTEXITCODE -ne 0) {
        throw "keytool failed with exit code $LASTEXITCODE"
    }
    Write-Host "[build-android-release] Keystore created: $keystoreFullPath" -ForegroundColor Green
} else {
    Write-Host "[build-android-release] Using existing release keystore: $keystoreFullPath" -ForegroundColor Cyan
}

# 2. Configure optional single-ABI Gradle filter for lean release APK
$prevDyadAbi = $env:DYAD_ANDROID_ABI
$prevGradleDyadAbi = $env:ORG_GRADLE_PROJECT_dyadAbi
$prevGradleAbis = $env:ORG_GRADLE_PROJECT_abis

$normalizedAbi = if ($Abi) { $Abi.Trim() } else { '' }
$useAbiFilter = $normalizedAbi -and ($normalizedAbi.ToLowerInvariant() -ne 'all')

Push-Location $mobileDir
try {
    if ($useAbiFilter) {
        Write-Host "[build-android-release] Stripping release APK to ABI: $normalizedAbi" -ForegroundColor Cyan
        $env:DYAD_ANDROID_ABI = $normalizedAbi
        $env:ORG_GRADLE_PROJECT_dyadAbi = $normalizedAbi
        $env:ORG_GRADLE_PROJECT_abis = $normalizedAbi
    } else {
        Write-Host "[build-android-release] Building universal multi-ABI release APK..." -ForegroundColor Cyan
        Remove-Item Env:\DYAD_ANDROID_ABI -ErrorAction SilentlyContinue
        Remove-Item Env:\ORG_GRADLE_PROJECT_dyadAbi -ErrorAction SilentlyContinue
        Remove-Item Env:\ORG_GRADLE_PROJECT_abis -ErrorAction SilentlyContinue
    }

    & npx ns build android `
        --release `
        --no-hmr `
        --env.production `
        --key-store-path $keystoreFullPath `
        --key-store-password $KeystorePassword `
        --key-store-alias $KeyAlias `
        --key-store-alias-password $KeyAliasPassword

    if ($LASTEXITCODE -ne 0) {
        throw "NativeScript release build failed with exit code $LASTEXITCODE"
    }

    $apkDir = Join-Path $mobileDir 'platforms\android\app\build\outputs\apk\release'
    if (Test-Path $apkDir) {
        $apks = @(Get-ChildItem -Path $apkDir -Filter '*.apk' | Sort-Object LastWriteTime -Descending)
        if ($apks.Count -gt 0) {
            $apk = $apks[0]
            $sizeMb = [Math]::Round($apk.Length / 1MB, 2)
            Write-Host "[build-android-release] Release APK ready: $($apk.FullName) ($sizeMb MB)" -ForegroundColor Green
        }
    }
} finally {
    Pop-Location
    if ($null -ne $prevDyadAbi) { $env:DYAD_ANDROID_ABI = $prevDyadAbi } else { Remove-Item Env:\DYAD_ANDROID_ABI -ErrorAction SilentlyContinue }
    if ($null -ne $prevGradleDyadAbi) { $env:ORG_GRADLE_PROJECT_dyadAbi = $prevGradleDyadAbi } else { Remove-Item Env:\ORG_GRADLE_PROJECT_dyadAbi -ErrorAction SilentlyContinue }
    if ($null -ne $prevGradleAbis) { $env:ORG_GRADLE_PROJECT_abis = $prevGradleAbis } else { Remove-Item Env:\ORG_GRADLE_PROJECT_abis -ErrorAction SilentlyContinue }
}
