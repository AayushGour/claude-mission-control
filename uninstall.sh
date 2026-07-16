#!/bin/sh
# uninstall.sh — uninstaller for Claude Mission Control (CMC), macOS + Linux.
#
# Mirror-image counterpart of install.sh (task-board.md T19). Hosted at repo
# root alongside it, same stable raw-GitHub URL convention:
#
#   curl -fsSL https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/uninstall.sh | sh
#
# To pass flags (e.g. --purge) through a piped run, use `sh -s --`:
#
#   curl -fsSL https://raw.githubusercontent.com/AayushGour/claude-mission-control/master/uninstall.sh | sh -s -- --purge
#
# Windows users: see uninstall.ps1 (`irm .../uninstall.ps1 | iex`) instead.
#
# What this does:
#   1. Detects OS (uname -s) and removes the app install.sh placed:
#        macOS  -> /Applications/cmc.app (prompts for sudo only if not
#                  writable by the current user — same rule install.sh uses).
#        Linux  -> ~/.local/bin/cmc.
#   2. CMC's on-disk data (SQLite session history/database, per
#      internal/config.DataDir()) lives in a SEPARATE directory from the
#      app binary and is NEVER deleted silently:
#        macOS  -> ~/Library/Application Support/cmc
#        Linux  -> ${XDG_CONFIG_HOME:-~/.config}/cmc
#      Removing it is opt-in only: pass --purge for a non-interactive purge,
#      or answer the interactive y/n prompt this script shows when it can
#      reach a real terminal (`/dev/tty` — needed because when this script
#      is run via `curl | sh`, the process's own stdin is the piped script
#      source, not a terminal, so a plain `read` would just hit EOF). With
#      neither --purge nor a reachable terminal, the data directory is left
#      alone and this script says exactly where it is and how to remove it
#      later.
#
# Requires: nothing beyond a POSIX shell + coreutils (both ship with the OS).
# On macOS, `sudo` may be invoked if /Applications isn't user-writable.
set -eu

APP_NAME="cmc"
PURGE=false

log() {
  printf '%s\n' "$*"
}

err() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

usage() {
  cat <<EOF
Usage: uninstall.sh [--purge] [-h|--help]

  --purge      Also remove CMC's data directory (session history, database)
               without prompting. Off by default — data is never deleted
               silently.
  -h, --help   Show this help and exit.
EOF
}

detect_platform() {
  os="$(uname -s)"
  case "$os" in
    Darwin) PLATFORM="macos" ;;
    Linux) PLATFORM="linux" ;;
    *) err "unsupported OS '$os' — CMC only ships macOS and Linux uninstall via this script (Windows: use uninstall.ps1)" ;;
  esac
}

# remove_macos_app removes /Applications/cmc.app, the exact path install.sh
# (T19) installs to — sudo fallback mirrors install.sh's own writability
# check.
remove_macos_app() {
  app_path="/Applications/${APP_NAME}.app"

  if [ ! -d "$app_path" ]; then
    log "No installed app found at ${app_path} (already removed, or installed elsewhere) — skipping."
    return 0
  fi

  log "Removing ${app_path} ..."
  if [ -w "$app_path" ]; then
    rm -rf "$app_path"
  else
    log "${app_path} is not writable by the current user — requesting sudo ..."
    sudo rm -rf "$app_path"
  fi
  log "Removed ${app_path}."
}

# remove_linux_binary removes ~/.local/bin/cmc, the exact path install.sh
# (T19) installs to.
remove_linux_binary() {
  dest="${HOME}/.local/bin/${APP_NAME}"

  if [ ! -f "$dest" ]; then
    log "No installed binary found at ${dest} (already removed, or installed elsewhere) — skipping."
    return 0
  fi

  log "Removing ${dest} ..."
  rm -f "$dest"
  log "Removed ${dest}."
}

# data_dir prints the per-OS CMC data directory, matching
# internal/config.DataDir() (<os.UserConfigDir()>/cmc) exactly:
#   macOS: ~/Library/Application Support/cmc
#   Linux: $XDG_CONFIG_HOME/cmc, or ~/.config/cmc if unset (XDG default)
data_dir() {
  case "$PLATFORM" in
    macos) printf '%s\n' "${HOME}/Library/Application Support/${APP_NAME}" ;;
    linux) printf '%s\n' "${XDG_CONFIG_HOME:-${HOME}/.config}/${APP_NAME}" ;;
  esac
}

# maybe_purge_data_dir removes CMC's data directory only if --purge was
# passed, or if the user interactively confirms via /dev/tty. Never deletes
# session history/the SQLite database by default (opt-in only, per policy).
maybe_purge_data_dir() {
  dir="$(data_dir)"

  if [ ! -d "$dir" ]; then
    log "No data directory found at ${dir} — nothing to purge."
    return 0
  fi

  do_remove=false
  if [ "$PURGE" = true ]; then
    do_remove=true
  elif [ -e /dev/tty ]; then
    printf 'Also remove CMC data (session history, database) at %s? [y/N] ' "$dir" > /dev/tty
    reply=""
    # shellcheck disable=SC2039 # `read ... < /dev/tty` is POSIX-portable in practice across sh/dash/bash/zsh.
    read -r reply < /dev/tty || reply=""
    case "$reply" in
      [Yy] | [Yy][Ee][Ss]) do_remove=true ;;
      *) do_remove=false ;;
    esac
  else
    log ""
    log "NOTE: no interactive terminal available and --purge was not passed."
    log "CMC's data (session history, database) was left in place at: ${dir}"
    log "Re-run with --purge to remove it, or delete that directory manually."
  fi

  if [ "$do_remove" = true ]; then
    rm -rf "$dir"
    log "Removed ${dir}."
  else
    [ "$PURGE" = true ] || log "Keeping ${dir}."
  fi
}

main() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --purge) PURGE=true ;;
      -h | --help)
        usage
        exit 0
        ;;
      *) err "unknown argument '$1' (see --help)" ;;
    esac
    shift
  done

  detect_platform
  case "$PLATFORM" in
    macos) remove_macos_app ;;
    linux) remove_linux_binary ;;
  esac
  maybe_purge_data_dir

  log "CMC uninstall complete."
}

main "$@"
