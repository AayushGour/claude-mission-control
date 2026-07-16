package update

import (
	"context"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// eventEmitter abstracts runtime.EventsEmit behind an interface.
//
// This is a required exec-boundary-style seam, not a stylistic choice —
// same reasoning as internal/discovery's, internal/reconcile's, and
// internal/session's own eventEmitter (D14): runtime.EventsEmit(ctx, ...)
// calls log.Fatalf (os.Exit) internally if ctx doesn't carry a real
// Wails-initialized "events" value, which would kill the whole test binary
// rather than fail one assertion. Production code uses wailsEventEmitter;
// tests inject a fake that just records calls.
type eventEmitter interface {
	Emit(ctx context.Context, eventName string, data ...interface{})
}

// wailsEventEmitter is the production eventEmitter, backed by the real
// Wails runtime.
type wailsEventEmitter struct{}

func (wailsEventEmitter) Emit(ctx context.Context, eventName string, data ...interface{}) {
	runtime.EventsEmit(ctx, eventName, data...)
}
