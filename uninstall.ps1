<#
.SYNOPSIS
    Uninstaller for Claude Mission Control (CMC) on Windows.

.DESCRIPTION
    Mirror-image counterpart of install.ps1 (task-board.md T19/T38). Hosted
    at repo root alongside it, same stable raw-GitHub URL convention:

        irm https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/uninstall.ps1 | iex

    macOS/Linux users: see uninstall.sh (`curl -fsSL .../uninstall.sh | sh`) instead.

    What this does:
      1. CMC's Windows install (install.ps1) is Wails' own NSIS installer
         (cmc-amd64-installer.exe), which already generates and registers a
         real uninstaller (build/windows/installer/wails_tools.nsh writes
         "UninstallString"/"QuietUninstallString" into the Windows
         Uninstall registry key, and "QuietUninstallString" already uses
         NSIS's standard silent switch `/S` — the same convention
         install.ps1 uses to install). This script's job is to find that
         registered uninstaller and invoke it silently, not to reimplement
         file/shortcut/registry removal itself. It searches both
         HKLM (the default install scope: wails.json here sets no
         `WAILS_INSTALL_SCOPE`, so the NSIS template defaults to a
         machine-wide HKLM install) and HKCU (defensively, in case a future
         build ever switches to a per-user install scope), by
         `DisplayName -eq 'cmc'` (CMC's wails.json sets no `info` object,
         so Wails defaults both `Info.ProductName` and `Info.CompanyName`
         to the top-level `name` field, "cmc" — confirmed via Wails'
         source, not guessed).
      2. Runs the found uninstaller with its own registered
         QuietUninstallString (already `/S`) via `Start-Process -Verb RunAs`
         (the installer's uninstall section also requests admin elevation,
         same as install.ps1's install path).
      3. The NSIS uninstaller (project.nsi's "uninstall" section) already
         removes $INSTDIR, Start Menu/Desktop shortcuts, file/protocol
         associations, and the WebView2 runtime's per-app data path
         (`$AppData\cmc.exe`) — but it does NOT remove CMC's OWN data
         directory (`internal/config.DataDir()`, i.e. session history +
         SQLite database at `%AppData%\cmc` — note: no ".exe", a different
         folder than the WebView2 one NSIS already cleans up). Since that
         data is never supposed to be deleted silently, this script offers
         it as a separate, opt-in step: pass `-Purge` for a non-interactive
         purge, or answer the interactive y/n prompt this script shows in
         an interactive session. In a non-interactive session with no
         `-Purge`, the data directory is left alone and this script says
         exactly where it is.

.PARAMETER Purge
    Also remove CMC's data directory (session history, database) without
    prompting. Off by default — data is never deleted silently.

.EXAMPLE
    irm https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/uninstall.ps1 | iex

.EXAMPLE
    # Pass -Purge through a piped run by wrapping the downloaded script in a
    # scriptblock instead of piping straight into iex:
    $script = irm https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/uninstall.ps1
    & ([scriptblock]::Create($script)) -Purge
#>

[CmdletBinding()]
param(
    [switch]$Purge
)

function Write-Info {
    param([string]$Message)
    Write-Host $Message
}

# Find-CmcUninstaller searches the Windows Uninstall registry key (the exact
# key build/windows/installer/wails_tools.nsh's `wails.writeUninstaller`
# macro writes to) for CMC's entry, in both the default HKLM machine scope
# and HKCU (defensive — covers a future WAILS_INSTALL_SCOPE=user build).
function Find-CmcUninstaller {
    $uninstallPaths = @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )

    foreach ($path in $uninstallPaths) {
        $entries = Get-ItemProperty -Path $path -ErrorAction SilentlyContinue |
            Where-Object { $_.DisplayName -eq 'cmc' }
        foreach ($entry in $entries) {
            if ($entry.QuietUninstallString -or $entry.UninstallString) {
                return $entry
            }
        }
    }

    return $null
}

# Invoke-CmcUninstaller parses the registry's uninstall command string
# (e.g. `"C:\Program Files\cmc\cmc\uninstall.exe" /S`) into an executable
# path + argument list, then runs it elevated.
function Invoke-CmcUninstaller {
    param([Parameter(Mandatory)]$Entry)

    $command = if ($Entry.QuietUninstallString) { $Entry.QuietUninstallString } else { "$($Entry.UninstallString) /S" }

    if ($command -match '^\s*"([^"]+)"\s*(.*)$') {
        $exePath = $Matches[1]
        $argString = $Matches[2].Trim()
    } elseif ($command -match '^\s*(\S+)\s*(.*)$') {
        $exePath = $Matches[1]
        $argString = $Matches[2].Trim()
    } else {
        throw "Could not parse uninstall command from registry: $command"
    }

    if (-not (Test-Path $exePath)) {
        throw "Registered uninstaller not found on disk at '$exePath' (registry entry is stale) - CMC may already be uninstalled."
    }

    Write-Info "Running $exePath $argString ..."
    $startArgs = @{
        FilePath = $exePath
        Verb     = 'RunAs'
        PassThru = $true
        Wait     = $true
    }
    if ($argString) {
        $startArgs['ArgumentList'] = $argString
    }
    $proc = Start-Process @startArgs
    if ($proc.ExitCode -ne 0) {
        throw "Uninstaller exited with code $($proc.ExitCode)"
    }
}

# Confirm-DataPurge returns $true only if the caller passed -Purge, or if an
# interactive session's y/n prompt confirms — never deletes CMC's data
# directory (session history, database) silently otherwise.
function Confirm-DataPurge {
    param([Parameter(Mandatory)][string]$DataDir)

    if (-not (Test-Path $DataDir)) {
        Write-Info "No data directory found at $DataDir - nothing to purge."
        return $false
    }

    if ($Purge) {
        return $true
    }

    if (-not [Environment]::UserInteractive) {
        Write-Info ''
        Write-Info "NOTE: non-interactive session and -Purge was not passed."
        Write-Info "CMC's data (session history, database) was left in place at: $DataDir"
        Write-Info 'Re-run with -Purge to remove it, or delete that folder manually.'
        return $false
    }

    try {
        $reply = Read-Host "Also remove CMC data (session history, database) at $DataDir? [y/N]"
    } catch {
        Write-Info "Could not prompt interactively - leaving data directory in place. Re-run with -Purge to remove it."
        return $false
    }

    return ($reply -match '^(?i:y(es)?)$')
}

function Main {
    $entry = Find-CmcUninstaller
    if ($null -eq $entry) {
        Write-Warning "No registered CMC uninstaller found (searched HKLM/HKCU Uninstall keys for DisplayName 'cmc') - CMC may not be installed, or was installed manually. Skipping the app-removal step."
    } else {
        Invoke-CmcUninstaller -Entry $entry
        Write-Info 'CMC app uninstalled.'
    }

    # internal/config.DataDir() resolves to <os.UserConfigDir()>/cmc; on
    # Windows, Go's os.UserConfigDir() returns %AppData% (Roaming), i.e.
    # the same env var PowerShell exposes as $env:APPDATA.
    $dataDir = Join-Path $env:APPDATA 'cmc'
    if (Confirm-DataPurge -DataDir $dataDir) {
        Remove-Item -Path $dataDir -Recurse -Force
        Write-Info "Removed $dataDir."
    } elseif (Test-Path $dataDir) {
        Write-Info "Keeping $dataDir."
    }

    Write-Info 'CMC uninstall complete.'
}

Main
