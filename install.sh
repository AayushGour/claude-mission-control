#!/bin/sh
# install.sh — installer / updater for Claude Mission Control (CMC),
# macOS + Linux.
#
# Hosted at repo root so it has a stable raw-GitHub URL (see task-board.md
# T19, Project Plan.md §8/§10.16/§22 D4):
#
#   curl -fsSL https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/install.sh | sh
#
# Windows users: see install.ps1 (`irm .../install.ps1 | iex`) instead.
#
# What this does:
#   1. Detects OS (uname -s) and architecture (uname -m).
#   2. Downloads the matching packaged artifact from CMC's latest GitHub
#      Release, via GitHub's stable "latest" alias:
#        https://github.com/<owner>/<repo>/releases/latest/download/<asset>
#      (Asset names below match exactly what
#      .github/workflows/release.yml (T18) publishes — keep in sync if
#      that workflow's artifact names ever change.)
#        macOS:  cmc.dmg                  (universal — Intel + Apple Silicon)
#        Linux:  cmc-linux-amd64.AppImage (amd64 only — no arm64 build yet)
#   3. Installs it:
#        macOS  -> mounts the .dmg, copies cmc.app into /Applications
#                  (prompts for sudo only if /Applications isn't writable).
#        Linux  -> places the AppImage at ~/.local/bin/cmc, chmod +x.
#   4. Doubles as the UPDATE mechanism (§10.16, D9): re-running this script
#      re-downloads the latest artifact and reinstalls over the existing
#      one. v1 does not attempt installed-version detection before
#      downloading — see Project Plan.md D9's documented v1 simplification.
#
# Requires: curl, and (on macOS) hdiutil (both ship with the OS).
set -eu

REPO_OWNER="AayushGour"
REPO_NAME="claude-mission-control"
RELEASE_BASE_URL="https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/latest/download"
APP_NAME="cmc"

log() {
  printf '%s\n' "$*"
}

err() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

need_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    err "required command '$1' not found on PATH"
  fi
}

detect_platform() {
  os="$(uname -s)"
  arch="$(uname -m)"
  case "$os" in
    Darwin) PLATFORM="macos" ;;
    Linux) PLATFORM="linux" ;;
    *) err "unsupported OS '$os' — CMC only ships macOS and Linux installers via this script (Windows: use install.ps1)" ;;
  esac
  ARCH="$arch"
}

# install_macos downloads cmc.dmg, mounts it, and copies cmc.app into
# /Applications, replacing any existing install (update path).
install_macos() {
  need_cmd hdiutil

  asset="${APP_NAME}.dmg"
  url="${RELEASE_BASE_URL}/${asset}"
  dest="/Applications/${APP_NAME}.app"

  tmpdir="$(mktemp -d)"
  trap 'rm -rf "$tmpdir"' EXIT
  dmg_path="${tmpdir}/${asset}"

  log "Downloading ${url} ..."
  curl -fsSL -o "$dmg_path" "$url" || err "download failed: $url"

  log "Mounting disk image ..."
  if ! mount_output="$(hdiutil attach "$dmg_path" -nobrowse -readonly 2>&1)"; then
    err "failed to mount ${dmg_path}: ${mount_output}"
  fi
  mount_point="$(printf '%s\n' "$mount_output" | grep '/Volumes/' | tail -1 | awk -F'\t' '{print $NF}' | sed 's/[[:space:]]*$//')"
  [ -n "$mount_point" ] || err "could not determine mount point from hdiutil output"
  trap 'hdiutil detach "$mount_point" -quiet >/dev/null 2>&1 || true; rm -rf "$tmpdir"' EXIT

  app_source="${mount_point}/${APP_NAME}.app"
  [ -d "$app_source" ] || err "expected ${APP_NAME}.app inside the mounted disk image, not found"

  used_sudo=false
  if [ -d "$dest" ]; then
    log "Updating existing install at ${dest} ..."
    if [ -w "$dest" ]; then
      rm -rf "$dest"
    else
      sudo rm -rf "$dest"
      used_sudo=true
    fi
  else
    log "Installing to ${dest} ..."
  fi

  if [ -w "/Applications" ] && [ "$used_sudo" = false ]; then
    cp -R "$app_source" "$dest"
  else
    log "/Applications is not writable by the current user — requesting sudo ..."
    sudo cp -R "$app_source" "$dest"
    used_sudo=true
  fi

  # CI's .dmg is unsigned/un-notarized until Apple Developer credentials are
  # configured for the release pipeline (.github/workflows/release.yml).
  # Without codesigning, Gatekeeper quarantines freshly-downloaded apps and
  # refuses to open them from Finder. Strip the quarantine flag so the app
  # opens normally — a standard, well-known step for distributing unsigned
  # dev tools via an install script (the same thing Homebrew Cask does for
  # `--no-quarantine` casks). Best-effort only: never fail the install over
  # this, and it becomes a no-op once the release pipeline starts shipping
  # signed/notarized builds.
  if [ "$used_sudo" = true ]; then
    sudo xattr -dr com.apple.quarantine "$dest" 2>/dev/null || true
  else
    xattr -dr com.apple.quarantine "$dest" 2>/dev/null || true
  fi

  log "CMC installed to ${dest}."
  log "Launch it from Finder/Spotlight, or: open '${dest}'"
}

# install_linux downloads the amd64 AppImage and places it at
# ~/.local/bin/cmc, replacing any existing install (update path).
install_linux() {
  case "$ARCH" in
    x86_64 | amd64) : ;;
    *) err "unsupported Linux architecture '$ARCH' — CI currently only publishes an amd64 AppImage (see .github/workflows/release.yml)" ;;
  esac

  asset="${APP_NAME}-linux-amd64.AppImage"
  url="${RELEASE_BASE_URL}/${asset}"

  install_dir="${HOME}/.local/bin"
  mkdir -p "$install_dir"
  dest="${install_dir}/${APP_NAME}"

  tmpdir="$(mktemp -d)"
  trap 'rm -rf "$tmpdir"' EXIT
  tmp_path="${tmpdir}/${asset}"

  if [ -f "$dest" ]; then
    log "Updating existing install at ${dest} ..."
  else
    log "Installing to ${dest} ..."
  fi

  log "Downloading ${url} ..."
  curl -fsSL -o "$tmp_path" "$url" || err "download failed: $url"
  chmod +x "$tmp_path"
  mv "$tmp_path" "$dest"

  case ":${PATH}:" in
    *":${install_dir}:"*) : ;;
    *)
      log ""
      log "NOTE: ${install_dir} is not on your PATH."
      log "Add this to your shell profile (~/.bashrc, ~/.zshrc, ~/.profile, etc.):"
      log "  export PATH=\"${install_dir}:\$PATH\""
      ;;
  esac

  log "CMC installed to ${dest}. Run it with: ${APP_NAME}"
}

main() {
  need_cmd curl
  detect_platform
  case "$PLATFORM" in
    macos) install_macos ;;
    linux) install_linux ;;
  esac
}

main "$@"
