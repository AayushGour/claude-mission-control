package config

// Context-usage band thresholds (project-context.md Assumption #4,
// design.md §2.4 — ux-designer decision). Percentages are whole numbers,
// bands are inclusive of their lower bound:
//
//	green:  0  <= pct < 60
//	yellow: 60 <= pct < 80
//	orange: 80 <= pct < 93
//	red:    93 <= pct <= 100
//
// This is the ONLY place these breakpoints are defined. The frontend's
// mirrored TS constants (lib/ipc, T4/T11) must match these numbers
// exactly — never re-derive them per component.
const (
	// ContextThresholdYellow is the percentage at which the green band
	// ends and the yellow band begins.
	ContextThresholdYellow = 60

	// ContextThresholdOrange is the percentage at which the yellow band
	// ends and the orange band begins. This is also where the "context
	// nearly exhausted" notification (§10.12) first fires.
	ContextThresholdOrange = 80

	// ContextThresholdRed is the percentage at which the orange band ends
	// and the red (critical) band begins. The notification re-fires once
	// here if the orange-band notification was dismissed and usage kept
	// climbing.
	ContextThresholdRed = 93
)

// ContextBand names the four context-usage severity bands.
type ContextBand string

const (
	ContextBandGreen  ContextBand = "green"
	ContextBandYellow ContextBand = "yellow"
	ContextBandOrange ContextBand = "orange"
	ContextBandRed    ContextBand = "red"
)

// ContextBandForPercent maps a context-usage percentage (0-100) to its
// severity band using the thresholds above. Percentages below 0 clamp to
// green; above 100 clamp to red.
func ContextBandForPercent(pct int) ContextBand {
	switch {
	case pct >= ContextThresholdRed:
		return ContextBandRed
	case pct >= ContextThresholdOrange:
		return ContextBandOrange
	case pct >= ContextThresholdYellow:
		return ContextBandYellow
	default:
		return ContextBandGreen
	}
}
