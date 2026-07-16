package update

import (
	"fmt"
	"strconv"
	"strings"
)

// normalizeVersion strips a leading "v" (GitHub release tags conventionally
// look like "v1.2.3") and surrounding whitespace, so callers can compare a
// tag against internal/config.AppVersion (unprefixed) without either side
// having to guess the other's convention.
func normalizeVersion(v string) string {
	return strings.TrimPrefix(strings.TrimSpace(v), "v")
}

// parseVersion parses a normalizeVersion'd semver-shaped string
// ("MAJOR.MINOR.PATCH", optionally followed by a "-prerelease" or
// "+build" suffix, which is ignored for comparison purposes — v1
// only needs ordering, not full semver precedence semantics) into its
// three numeric segments. Missing trailing segments (e.g. "1.2") default to
// 0.
func parseVersion(v string) ([3]int, error) {
	v = normalizeVersion(v)
	if i := strings.IndexAny(v, "-+"); i >= 0 {
		v = v[:i]
	}

	parts := strings.Split(v, ".")
	var out [3]int
	for i := 0; i < 3; i++ {
		if i >= len(parts) {
			break
		}
		n, err := strconv.Atoi(parts[i])
		if err != nil {
			return out, fmt.Errorf("parsing version segment %q in %q: %w", parts[i], v, err)
		}
		out[i] = n
	}
	return out, nil
}

// isNewer reports whether latest is a strictly greater version than
// current (both raw, possibly "v"-prefixed, version strings).
func isNewer(latest, current string) (bool, error) {
	l, err := parseVersion(latest)
	if err != nil {
		return false, fmt.Errorf("parsing latest version %q: %w", latest, err)
	}
	c, err := parseVersion(current)
	if err != nil {
		return false, fmt.Errorf("parsing current version %q: %w", current, err)
	}

	for i := 0; i < 3; i++ {
		if l[i] != c[i] {
			return l[i] > c[i], nil
		}
	}
	return false, nil
}
