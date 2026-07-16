package session

import (
	"context"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// eventEmitter abstracts runtime.EventsEmit behind an interface.
//
// This is a required exec-boundary-style seam, not a stylistic choice:
// runtime.EventsEmit(ctx, ...) calls log.Fatalf (os.Exit) internally if
// ctx doesn't carry a real Wails-initialized "events" value (verified
// against the Wails v2 source, pkg/runtime/runtime.go's getEvents) — a
// plain context.Background() in a unit test would kill the whole test
// binary, not just fail the assertion. Production code uses
// wailsEventEmitter; tests inject a fake that just records calls.
type eventEmitter interface {
	Emit(ctx context.Context, eventName string, data ...interface{})
}

// wailsEventEmitter is the production eventEmitter, backed by the real
// Wails runtime.
type wailsEventEmitter struct{}

func (wailsEventEmitter) Emit(ctx context.Context, eventName string, data ...interface{}) {
	runtime.EventsEmit(ctx, eventName, data...)
}
