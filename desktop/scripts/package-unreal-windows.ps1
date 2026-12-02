# Build and stage the Windows Unreal edition on a machine with the licensed engine installed.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$UnrealRoot,
    [Parameter(Mandatory)][string]$OutputDirectory,
    [string]$DLSSPluginDirectory
)
$ErrorActionPreference = 'Stop'
$Repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$Engine = (Resolve-Path $UnrealRoot).Path
$Build = Join-Path $Engine 'Engine/Build/BatchFiles/Build.bat'
$UAT = Join-Path $Engine 'Engine/Build/BatchFiles/RunUAT.bat'
$Editor = Join-Path $Engine 'Engine/Binaries/Win64/UnrealEditor-Cmd.exe'
foreach ($Tool in @($Build, $UAT, $Editor)) {
    if (!(Test-Path -LiteralPath $Tool)) { throw "The Unreal Engine Windows installation is missing $Tool" }
}
$Version = Get-Content (Join-Path $Engine 'Engine/Build/Build.version') -Raw | ConvertFrom-Json
if ($Version.MajorVersion -ne 5 -or $Version.MinorVersion -ne 6) {
    throw 'Install Unreal Engine 5.6 for the matching Unreal and optional DLSS build.'
}
$Go = (Get-Command go -CommandType Application).Source
$Node = (Get-Command node -CommandType Application).Source
$Destination = (New-Item -Path $OutputDirectory -ItemType Directory -Force).FullName
$Stage = Join-Path ([System.IO.Path]::GetTempPath()) ('poly-nation-' + [guid]::NewGuid().ToString('N'))
$ProjectDirectory = Join-Path $Stage 'Project'
$Project = Join-Path $ProjectDirectory 'PolyNationUnreal.uproject'

function Invoke-BuildTool([string]$Executable, [string[]]$ToolArguments) {
    & $Executable @ToolArguments
    if ($LASTEXITCODE -ne 0) { throw "$Executable failed with exit code $LASTEXITCODE" }
}

try {
    New-Item -ItemType Directory -Path $ProjectDirectory | Out-Null
    foreach ($Entry in @('Config', 'Scripts', 'Source', 'PolyNationUnreal.uproject')) {
        Copy-Item -LiteralPath (Join-Path $Repo "desktop/unreal/$Entry") -Destination $ProjectDirectory -Recurse
    }
    if ($DLSSPluginDirectory) {
        $PluginSource = (Resolve-Path $DLSSPluginDirectory).Path
        $Plugins = Join-Path $ProjectDirectory 'Plugins'
        New-Item -ItemType Directory -Path $Plugins | Out-Null
        # NVIDIA distributes the plugin and its companion plugins as a matched bundle.
        $Descriptors = @(Get-ChildItem -Path $PluginSource -Filter '*.uplugin' -Recurse -File)
        if (!($Descriptors.BaseName -contains 'DLSS')) { throw 'Specify the directory containing the Unreal 5.6 NVIDIA DLSS plugin bundle.' }
        foreach ($Descriptor in $Descriptors) {
            Copy-Item -LiteralPath $Descriptor.Directory.FullName -Destination (Join-Path $Plugins $Descriptor.BaseName) -Recurse
        }
        $Description = Get-Content -LiteralPath $Project -Raw | ConvertFrom-Json
        $Description.Plugins += @{ Name = 'DLSS'; Enabled = $true }
        $Description | ConvertTo-Json -Depth 16 | Set-Content -LiteralPath $Project -Encoding ascii
    }
    Invoke-BuildTool $Build @('PolyNationUnrealEditor', 'Win64', 'Development', "-Project=$Project", '-WaitMutex')
    Invoke-BuildTool $Node @((Join-Path $ProjectDirectory 'Scripts/surface_tiles.cjs'),
        (Join-Path $Repo 'src/render-surfaces.js'), (Join-Path $ProjectDirectory 'Scripts/tiles'))
    $MaterialScript = Join-Path $ProjectDirectory 'Scripts/prepare_assets.py'
    Invoke-BuildTool $Editor @($Project, '-run=pythonscript', "-script=$MaterialScript", '-unattended', '-NullRHI', '-nosplash')
    $Archive = Join-Path $Stage 'Cooked'
    Invoke-BuildTool $UAT @('BuildCookRun', "-project=$Project", '-platform=Win64', '-clientconfig=Shipping',
        '-build', '-cook', '-map=/Engine/Maps/Entry', '-stage', '-pak', '-prereqs', '-archive', "-archivedirectory=$Archive", '-unattended')
    $PackageFolder = Get-ChildItem -LiteralPath $Archive -Directory | Where-Object {
        Test-Path -LiteralPath (Join-Path $_.FullName 'PolyNationUnreal.exe')
    } | Select-Object -First 1
    if (!$PackageFolder) { throw 'Unreal did not produce the packaged Win64 executable.' }
    $Package = $PackageFolder.FullName
    $Generator = Join-Path $Package 'generator'
    $Bridge = Join-Path $Generator 'desktop/baker'
    New-Item -ItemType Directory -Path $Bridge -Force | Out-Null
    foreach ($Entry in @('index.html', 'favicon.png', 'src', 'assets', 'references', 'tools')) {
        Copy-Item -LiteralPath (Join-Path $Repo $Entry) -Destination $Generator -Recurse
    }
    foreach ($Script in @('scene.js', 'studio_host.js')) {
        Copy-Item -LiteralPath (Join-Path $Repo "desktop/baker/$Script") -Destination $Bridge
    }
    $Licenses = (New-Item -ItemType Directory -Path (Join-Path $Package 'licenses') -Force).FullName
    Get-ChildItem -Path (Join-Path $Repo 'desktop/licenses') -Filter '*.txt' | Where-Object {
        $_.Name -notlike 'GODOT*'
    } | Copy-Item -Destination $Licenses
    Push-Location (Join-Path $Repo 'desktop/baker')
    try {
        $env:GOOS = 'windows'
        $env:GOARCH = 'amd64'
        $env:CGO_ENABLED = '0'
        Invoke-BuildTool $Go @('build', '-trimpath', '-ldflags=-s -w -H windowsgui', '-o', (Join-Path $Package 'poly-nation-baker.exe'), '.')
    } finally { Pop-Location }
    Copy-Item -LiteralPath (Join-Path $Repo 'desktop/unreal/WINDOWS.txt') -Destination (Join-Path $Package 'README.txt')
    $Zip = Join-Path $Destination 'Poly-Nation-Studio-Unreal-Windows-x64.zip'
    $ArchiveTool = (Get-Command tar.exe -CommandType Application).Source
    # Windows bsdtar can produce ZIP64 archives once the cooked texture set grows.
    Invoke-BuildTool $ArchiveTool @('-a', '-c', '-f', $Zip, '-C', $Package, '.')
    Get-FileHash -LiteralPath $Zip -Algorithm SHA256
} finally {
    if (Test-Path -LiteralPath $Stage) { Remove-Item -LiteralPath $Stage -Recurse -Force }
}
