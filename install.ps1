<#
.SYNOPSIS
    Installer / updater for Claude Mission Control (CMC) on Windows.

.DESCRIPTION
    Hosted at repo root so it has a stable raw-GitHub URL (see
    task-board.md T19, Project Plan.md SS8/SS10.16/SS22 D4):

        irm https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.ps1 | iex

    macOS/Linux users: see install.sh (`curl -fsSL .../install.sh | sh`) instead.

    What this does:
      1. Downloads the Windows NSIS installer (cmc-amd64-installer.exe) from
         CMC's latest GitHub Release, via GitHub's stable "latest" alias:
           https://github.com/<owner>/<repo>/releases/latest/download/<asset>
         (Asset name matches exactly what .github/workflows/release.yml
         (T18) publishes — keep in sync if that workflow's artifact name
         ever changes. Windows builds are amd64-only today; this script
         bails out early and clearly on other architectures.)
      2. Runs it silently with NSIS's standard silent-install switch, `/S`
         (confirmed against how Wails' own NSIS template
         (build/windows/installer/wails_tools.nsh) wires
         QuietUninstallString, which also uses `/S`). The installer's own
         manifest already requests admin elevation
         (RequestExecutionLevel "admin"), so Windows will prompt for
         elevation regardless of how this script invokes it.
      3. Doubles as the UPDATE mechanism (SS10.16, D9): re-running this
         script re-downloads the latest installer and re-runs it silently
         over the existing install (NSIS reinstalls in place via its own
         registered uninstall/install keys). v1 does not attempt
         installed-version detection before downloading — see Project
         Plan.md D9's documented v1 simplification.

.EXAMPLE
    irm https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.ps1 | iex
#>

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$RepoOwner   = 'AayushGour'
$RepoName    = 'claude-mission-control'
$AssetName   = 'cmc-amd64-installer.exe'
$DownloadUrl = "https://github.com/$RepoOwner/$RepoName/releases/latest/download/$AssetName"

function Write-Info {
    param([string]$Message)
    Write-Host $Message
}

# Windows only ships an amd64 NSIS installer today (see
# .github/workflows/release.yml) — bail out early and clearly on other
# architectures rather than downloading an installer that won't run.
$arch = $env:PROCESSOR_ARCHITECTURE
if ($env:PROCESSOR_ARCHITEW6432) {
    # Running as a 32-bit process on a 64-bit OS reports the wrong value in
    # PROCESSOR_ARCHITECTURE; PROCESSOR_ARCHITEW6432 holds the real one.
    $arch = $env:PROCESSOR_ARCHITEW6432
}
if ($arch -ne 'AMD64') {
    throw "Unsupported architecture '$arch' - CMC's Windows installer is currently amd64-only. See .github/workflows/release.yml."
}

# Ensure TLS 1.2 is offered — Windows PowerShell 5.1 on older systems can
# default to TLS 1.0, which GitHub's servers reject. PowerShell 7+ already
# defaults to modern TLS; this is a harmless no-op there.
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {
    Write-Verbose "Could not explicitly enable TLS 1.2 (older .NET Framework) - continuing; the download itself will fail loudly if TLS negotiation fails."
}

$tempDir = Join-Path $env:TEMP ("cmc-install-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $tempDir | Out-Null
$installerPath = Join-Path $tempDir $AssetName

try {
    Write-Info "Downloading $DownloadUrl ..."
    Invoke-WebRequest -Uri $DownloadUrl -OutFile $installerPath -UseBasicParsing

    Write-Info "Running installer silently (this also doubles as the update path - it installs over any existing CMC install) ..."
    # -Verb RunAs makes the elevation request explicit; the installer's own
    # manifest (RequestExecutionLevel "admin") would force it anyway.
    $proc = Start-Process -FilePath $installerPath -ArgumentList '/S' -Verb RunAs -PassThru -Wait
    if ($proc.ExitCode -ne 0) {
        throw "Installer exited with code $($proc.ExitCode)"
    }

    Write-Info "CMC installed/updated successfully."
}
finally {
    Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
}
