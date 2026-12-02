@echo off
setlocal DisableDelayedExpansion
set "POLY_NATION_LAUNCHER=%~f0"
if /i "%~1"=="--refresh" set "POLY_NATION_REFRESH=1"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$text = [IO.File]::ReadAllText($env:POLY_NATION_LAUNCHER); $marker = '# ' + 'Poly Nation launcher'; & ([scriptblock]::Create($text.Substring($text.IndexOf($marker) + $marker.Length)))"
set "POLY_NATION_RESULT=%ERRORLEVEL%"
if not "%POLY_NATION_RESULT%"=="0" pause
exit /b %POLY_NATION_RESULT%
# Poly Nation launcher
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Site = 'https://github.com/heyvian/poly-nation'
$Feed = 'https://raw.githubusercontent.com/heyvian/poly-nation/desktop-distribution/unreal-windows-latest.json'
$Product = 'PolyNationUnreal.exe'
$PackageName = 'Poly-Nation-Studio-Unreal-Windows-x64.zip'
$Storage = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'PolyNationUnrealLauncher'

function Open-Studio([string]$Folder) {
    $Executable = Join-Path $Folder $Product
    if (!(Test-Path -LiteralPath $Executable -PathType Leaf)) {
        throw 'The Unreal package is missing its Windows executable.'
    }
    Start-Process -FilePath $Executable -WorkingDirectory $Folder
}

function Save-Download([string]$Uri, [string]$File, [string]$SHA256) {
    # Use the published hash for game releases and official portable build tools.
    Invoke-WebRequest -Uri $Uri -OutFile $File -UseBasicParsing
    if ($SHA256 -and (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash -ne $SHA256) {
        throw "Checksum mismatch for $Uri"
    }
}

function Expand-Zip([string]$File, [string]$Folder) {
    New-Item -ItemType Directory -Path $Folder -Force | Out-Null
    & tar.exe -xf $File -C $Folder
    if ($LASTEXITCODE -ne 0) { throw "Could not extract $File" }
}

function Find-Unreal {
    $Candidates = @($env:POLY_NATION_UNREAL_ROOT)
    foreach ($Base in @($env:ProgramFiles, ${env:ProgramFiles(x86)})) {
        if ($Base) { $Candidates += (Join-Path $Base 'Epic Games\UE_5.6') }
    }
    if ($env:ProgramData) {
        $Manifest = Join-Path $env:ProgramData 'Epic\UnrealEngineLauncher\LauncherInstalled.dat'
        if (Test-Path -LiteralPath $Manifest) {
            $Installations = (Get-Content -LiteralPath $Manifest -Raw | ConvertFrom-Json).InstallationList
            $Candidates += @($Installations | Where-Object { $_.AppName -eq 'UE_5.6' } | ForEach-Object { $_.InstallLocation })
        }
    }
    foreach ($RegistryPath in @('HKLM:\SOFTWARE\EpicGames\Unreal Engine\5.6', 'HKCU:\Software\Epic Games\Unreal Engine\Builds')) {
        if (!(Test-Path $RegistryPath)) { continue }
        $Candidates += @((Get-Item -Path $RegistryPath).GetValueNames() | ForEach-Object {
            (Get-Item -Path $RegistryPath).GetValue($_)
        })
    }
    foreach ($Path in $Candidates) {
        if ((Test-Unreal $Path)) { return $Path }
    }
    $Custom = Read-Host 'Unreal Engine 5.6 was not found. Paste its installation folder or press Enter for Epic instructions'
    if ($Custom) {
        $Custom = $Custom.Trim().Trim('"')
        if ((Test-Unreal $Custom)) { return $Custom }
    }
    throw 'Install Unreal Engine 5.6 in Epic Games Launcher > Unreal Engine > Library, then run this file again. https://www.unrealengine.com/download'
}

function Test-Unreal([string]$Path) {
    if (!$Path -or !(Test-Path -LiteralPath (Join-Path $Path 'Engine\Binaries\Win64\UnrealEditor-Cmd.exe'))) { return $false }
    $Version = Get-Content -LiteralPath (Join-Path $Path 'Engine\Build\Build.version') -Raw | ConvertFrom-Json
    return $Version.MajorVersion -eq 5 -and $Version.MinorVersion -eq 6
}

function Test-WindowsTools {
    if (!${env:ProgramFiles(x86)}) { return $false }
    $VSWhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (!(Test-Path -LiteralPath $VSWhere)) { return $false }
    $Compiler = & $VSWhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if (!$Compiler) { return $false }
    $Kits = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows Kits\Installed Roots' -Name KitsRoot10 -ErrorAction SilentlyContinue
    $Include = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\Include'
    if ($Kits.KitsRoot10) { $Include = Join-Path $Kits.KitsRoot10 'Include' }
    $SDK = Get-ChildItem -LiteralPath $Include -Directory -ErrorAction SilentlyContinue | Where-Object {
        $_.Name -match '^10\.0\.\d+\.\d+$' -and [version]$_.Name -ge [version]'10.0.19041.0' -and
            (Test-Path -LiteralPath (Join-Path $_.FullName 'um\Windows.h')) -and
            (Test-Path -LiteralPath (Join-Path $_.FullName 'ucrt\corecrt.h'))
    } | Select-Object -First 1
    return [bool]$SDK
}

function Add-WindowsTools([string]$Work) {
    if (Test-WindowsTools) { return }
    $Answer = Read-Host 'Install Microsoft C++ Build Tools and the Windows SDK now? This can take time and may ask for administrator approval [y/N]'
    if ($Answer -notmatch '^(y|yes)$') { throw 'The first build needs Microsoft C++ Build Tools and a Windows SDK.' }
    $Installer = Join-Path $Work 'vs_BuildTools.exe'
    Save-Download 'https://aka.ms/vs/17/release/vs_BuildTools.exe' $Installer
    $Signature = Get-AuthenticodeSignature -LiteralPath $Installer
    if ($Signature.Status -ne 'Valid' -or $Signature.SignerCertificate.Subject -notmatch '\bMicrosoft Corporation\b') {
        throw 'Microsoft Build Tools did not have a valid Microsoft signature.'
    }
    $Arguments = @('--passive','--wait','--norestart','--add','Microsoft.VisualStudio.Workload.VCTools',
        '--includeRecommended','--add','Microsoft.VisualStudio.Component.Windows11SDK.22621',
        '--add','Microsoft.VisualStudio.Component.VC.14.38.17.8.x86.x64')
    $Process = Start-Process -FilePath $Installer -ArgumentList $Arguments -Wait -PassThru
    if ($Process.ExitCode -eq 3010) { throw 'Restart Windows to finish installing the build tools, then run this file again.' }
    if ($Process.ExitCode -ne 0 -or !(Test-WindowsTools)) {
        throw "Microsoft C++ Build Tools setup did not finish successfully (exit code $($Process.ExitCode))."
    }
}

function Add-PortableTool([string]$Work, [string]$Version, [string]$Command, [string]$Uri, [string]$SHA256) {
    $Directory = Join-Path $Storage "Tools\$Version"
    $Program = Join-Path $Directory $Command
    if (!(Test-Path -LiteralPath $Program)) {
        Write-Host "Downloading $Version for this build..."
        $Zip = Join-Path $Work "$Version.zip"
        $Unpacked = Join-Path $Work $Version
        Save-Download $Uri $Zip $SHA256
        Expand-Zip $Zip $Unpacked
        if (!(Test-Path -LiteralPath (Join-Path $Unpacked $Command))) { throw "Could not find $Command in $Version." }
        New-Item -ItemType Directory -Path (Split-Path $Directory) -Force | Out-Null
        Move-Item -LiteralPath $Unpacked -Destination $Directory
    }
    $env:Path = "$(Split-Path $Program);$env:Path"
}

function Get-PublishedRelease {
    try { $Response = Invoke-WebRequest -Uri $Feed -UseBasicParsing -TimeoutSec 20 }
    catch {
        if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) { return }
        throw
    }
    $Release = $Response.Content | ConvertFrom-Json
    if ($Release.tag -notmatch '^unreal-v\d+\.\d+\.\d+$' -or $Release.digest -notmatch '^sha256:[0-9a-f]{64}$') {
        throw 'The Poly Nation Unreal release feed is invalid.'
    }
    return $Release
}

function Install-Studio([string]$Work) {
    $Release = Get-PublishedRelease
    if ($Release) {
        Write-Host 'Downloading the published Unreal app...'
        $Zip = Join-Path $Work $PackageName
        Save-Download "$Site/releases/download/$($Release.tag)/$PackageName" $Zip $Release.digest.Substring(7)
        return $Zip
    }
    Write-Host 'Preparing the first local Unreal build. This can take a while.'
    $Engine = Find-Unreal
    Add-WindowsTools $Work
    Add-PortableTool $Work 'go1.26.11' 'go\bin\go.exe' 'https://go.dev/dl/go1.26.11.windows-amd64.zip' '71ae086f0137e665f855a811cc119152b6a783e0bbc1b906e709f46d80141eb0'
    Add-PortableTool $Work 'node-v24.23.0' 'node-v24.23.0-win-x64\node.exe' 'https://nodejs.org/dist/v24.23.0/node-v24.23.0-win-x64.zip' '7f8cb5585b380e593928948c25f94dedea987f5f5a8d51fbbf3b2a1511cc8772'
    $Source = Join-Path $Work 'source.zip'
    Save-Download 'https://codeload.github.com/heyvian/poly-nation/zip/refs/heads/main' $Source
    Expand-Zip $Source $Work
    $Packager = Join-Path $Work 'poly-nation-main\desktop\scripts\package-unreal-windows.ps1'
    $Output = Join-Path $Work 'out'
    & $Packager -UnrealRoot $Engine -OutputDirectory $Output | Out-Host
    return (Join-Path $Output $PackageName)
}

$Work = $null
$Lock = $null
$Acquired = $false
$Recording = $false
try {
    New-Item -ItemType Directory -Path $Storage -Force | Out-Null
    $Current = Join-Path $Storage 'current.txt'
    if ($env:POLY_NATION_REFRESH -ne '1' -and (Test-Path -LiteralPath $Current)) {
        $SavedName = (Get-Content -LiteralPath $Current -Raw).Trim()
        if ($SavedName -match '^app-[0-9a-f]{32}$') {
            $SavedFolder = Join-Path $Storage $SavedName
            if (Test-Path -LiteralPath (Join-Path $SavedFolder $Product) -PathType Leaf) {
                Open-Studio $SavedFolder
                return
            }
        }
    }
    $Lock = [Threading.Mutex]::new($false, 'Local\PolyNationUnrealLauncher')
    try { $Acquired = $Lock.WaitOne(0) } catch [Threading.AbandonedMutexException] { $Acquired = $true }
    if (!$Acquired) { throw 'A Poly Nation setup is already running. Use the first setup window.' }
    $Log = Join-Path $Storage 'setup.log'
    Start-Transcript -Path $Log -Force | Out-Null
    $Recording = $true
    $Id = [guid]::NewGuid().ToString('N')
    $Work = (New-Item -ItemType Directory -Path (Join-Path $Storage "setup-$Id")).FullName
    $Archive = Install-Studio $Work
    $Install = Join-Path $Work 'install'
    Expand-Zip $Archive $Install
    if (!(Test-Path -LiteralPath (Join-Path $Install $Product))) { throw 'The package is missing PolyNationUnreal.exe.' }
    $Name = "app-$Id"
    $Folder = Join-Path $Storage $Name
    Move-Item -LiteralPath $Install -Destination $Folder
    Open-Studio $Folder
    Set-Content -LiteralPath $Current -Value $Name -Encoding ascii
} catch {
    Write-Host "`nPoly Nation setup stopped. $($_.Exception.Message)" -ForegroundColor Red
    if ($Recording) { Write-Host "Setup log at $Log" }
    exit 1
} finally {
    if ($Recording) { Stop-Transcript | Out-Null }
    if ($Work -and (Test-Path -LiteralPath $Work)) { Remove-Item -LiteralPath $Work -Recurse -Force -ErrorAction SilentlyContinue }
    if ($Acquired) { $Lock.ReleaseMutex() }
    if ($Lock) { $Lock.Dispose() }
}
