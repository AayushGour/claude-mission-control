# Claude Mission Control (CMC) — root Makefile.
# One command per side per coding-standards.md ("Formatter / linter",
# "Test framework + how to run"). Assumes `wails` (~/go/bin) and Go are on
# PATH per the environment setup in task-board.md T2.
#
# Frontend package manager: pnpm, invoked through `corepack pnpm` so the
# exact version pinned in frontend/package.json's "packageManager" field is
# always used regardless of what (if anything) is globally installed as
# `pnpm` — corepack ships with Node itself, no extra install required.

FRONTEND_DIR := frontend
# NOTE: corepack resolves the pinned package-manager version from the
# nearest package.json's "packageManager" field relative to the shell's
# *current directory* at invocation — `pnpm --dir` does not affect that
# resolution, so recipes `cd` into $(FRONTEND_DIR) rather than passing
# --dir.
PNPM := cd $(FRONTEND_DIR) && corepack pnpm

.PHONY: help
help:
	@echo "make dev          - wails dev (hot-reload desktop app)"
	@echo "make build        - wails build (current host OS/arch)"
	@echo "make build-linux  - cross-build for Linux with -tags webkit2_41"
	@echo "make lint         - go vet/lint + frontend eslint"
	@echo "make fmt          - gofmt/goimports + prettier --write"
	@echo "make test         - go test ./... + frontend vitest"
	@echo "make frontend-install - pnpm install (frontend deps)"

.PHONY: frontend-install
frontend-install:
	$(PNPM) install

.PHONY: dev
dev:
	wails dev

# Default `build` targets the host OS Wails is run on. Linux hosts/CI must
# still pass -tags webkit2_41 explicitly (see build-linux below) — the
# default webkit2gtk-4.0 tag is broken on Ubuntu 24.04+/Fedora 40+/Debian 13
# (project-context.md Constraints, Decision D3).
.PHONY: build
build:
	wails build

# Linux build: webkit2_41 build tag is REQUIRED (D3). This target
# cross-documents the flag; actually producing a Linux binary requires
# running on/against a Linux toolchain (this repo is authored/verified on
# macOS — see .claude/logs/devops.md).
.PHONY: build-linux
build-linux:
	wails build -platform linux/amd64 -tags webkit2_41

.PHONY: build-darwin
build-darwin:
	wails build -platform darwin/universal

# -nsis produces the NSIS installer .exe (build/bin/cmc-amd64-installer.exe)
# alongside the raw binary, matching .github/workflows/release.yml's
# Windows job (T18) — single source of truth for the build command.
.PHONY: build-windows
build-windows:
	wails build -platform windows/amd64 -nsis

.PHONY: lint
lint: lint-go lint-frontend

.PHONY: lint-go
lint-go:
	gofmt -l . | tee /dev/stderr | (! grep -q .)
	go vet ./...
	golangci-lint run ./...

.PHONY: lint-frontend
lint-frontend:
	$(PNPM) run lint
	$(PNPM) run format:check

.PHONY: fmt
fmt: fmt-go fmt-frontend

.PHONY: fmt-go
fmt-go:
	gofmt -w .
	goimports -w . 2>/dev/null || true

.PHONY: fmt-frontend
fmt-frontend:
	$(PNPM) run format

.PHONY: test
test: test-go test-frontend

.PHONY: test-go
test-go:
	go test ./...

.PHONY: test-frontend
test-frontend:
	$(PNPM) run test
