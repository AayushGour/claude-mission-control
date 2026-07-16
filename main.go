// Command cmc is the Wails v2 application bootstrap. It contains no
// business logic — it only embeds the built frontend assets, constructs
// the App (internal/app) and hands both to wails.Run.
//
// NOTE (devops, T2): coding-standards.md's Folder/module layout specifies
// `cmd/cmc/main.go`. The Wails v2 CLI hard-requires main.go to sit next to
// wails.json at the project root (confirmed against the Wails source/docs)
// and Go's `//go:embed` directive cannot reference a parent directory
// (`../frontend/dist`), so `all:frontend/dist` below could not be moved
// into a cmd/cmc subpackage. This file stays at the repo root as the
// smallest possible shim to satisfy both constraints; every actual
// responsibility (App struct, service wiring, event helpers) lives in
// internal/app, matching the *intent* of the standard even though the path
// differs. Recorded in project-context.md.
package main

import (
	"embed"
	"os"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"

	"cmc/internal/app"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	a, err := app.New()
	if err != nil {
		println("Error:", err.Error())
		os.Exit(1)
	}

	err = wails.Run(&options.App{
		Title:  "Claude Mission Control",
		Width:  1280,
		Height: 800,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 27, G: 38, B: 54, A: 1},
		OnStartup:        a.Startup,
		OnShutdown:       a.Shutdown,
		// Bind lists every struct instance whose exported methods should
		// get generated wailsjs TypeScript bindings (D5 IPC pattern). Only
		// App itself is bound (not a.Session directly) — internal/app.App's
		// exported methods are thin delegations to internal/session, and
		// SessionService.SetContext must stay reachable only from Go, never
		// from the frontend (it takes a context.Context, which JS can't
		// construct — see internal/session's D-correction comment). Binding
		// SessionService directly would expose SetContext as a callable
		// method too, since Wails binds every exported method on whatever's
		// in this list.
		Bind: []interface{}{
			a,
		},
	})

	if err != nil {
		println("Error:", err.Error())
		os.Exit(1)
	}
}
