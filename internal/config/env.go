package config

// ClaudeConfigDirEnvVar is the name of the environment variable that
// selects a Claude profile's config directory (D8: there is no --profile
// CLI flag — confirmed via `claude --help` — so profile attribution reads
// this env var instead, defaulting to ~/.claude when unset). Read from
// this package's constant everywhere it's needed — internal/profile (the
// current process's own env, via os.Getenv) and internal/discovery (an
// externally-discovered process's env, via gopsutil/ps eww) — never as an
// inline string literal at either call site.
const ClaudeConfigDirEnvVar = "CLAUDE_CONFIG_DIR"
