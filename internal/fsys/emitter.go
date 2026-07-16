package fsys

import (
	"context"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// eventEmitter abstracts runtime.EventsEmit behind an interface — a
// required exec-boundary-style seam, not a stylistic choice: identical
// reasoning to internal/session/internal/discovery/internal/reconcile/
// internal/update's own eventEmitter (runtime.EventsEmit(ctx, ...) calls
// log.Fatalf/os.Exit internally when ctx doesn't carry a real
// Wails-initialized "events" value, which would kill the whole test
// binary, not just fail an assertion). Production uses wailsEventEmitter;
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
