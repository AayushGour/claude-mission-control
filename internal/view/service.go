package view

import (
	"context"
	"fmt"

	"cmc/internal/config"
	"cmc/internal/store"
)

// ViewDTO is the wire shape List/Create and friends return to the
// frontend. It mirrors store.View's persisted fields plus the View's own
// custom Groups (with their members) nested inline — so a single List()
// call gives the frontend everything it needs to derive its client-side
// grouped/sorted/filtered render (D25) without a second round trip.
// Grouping/sorting/filtering COMPUTATION itself is NOT done here — only
// GroupingMode/SortMode/FiltersJSON/LayoutJSON are persisted+returned
// as-is.
type ViewDTO struct {
	ID           string              `json:"id"`
	Name         string              `json:"name"`
	Position     int                 `json:"position"`
	GroupingMode config.GroupingMode `json:"groupingMode"`
	SortMode     config.SortMode     `json:"sortMode"`
	// FiltersJSON/LayoutJSON are opaque JSON blobs — this package never
	// interprets them, same convention as store.View (D25).
	FiltersJSON string     `json:"filtersJson"`
	LayoutJSON  string     `json:"layoutJson"`
	Groups      []GroupDTO `json:"groups"`
}

// GroupDTO is the wire shape for a custom Group (design.md §8.2). Only
// relevant when the owning View's GroupingMode is "custom" — derived
// groupings never produce GroupDTOs, they're computed client-side (D25).
type GroupDTO struct {
	ID        string   `json:"id"`
	ViewID    string   `json:"viewId"`
	Name      string   `json:"name"`
	Position  int      `json:"position"`
	Collapsed bool     `json:"collapsed"`
	Members   []string `json:"members"`
}

// ViewChangedDTO is the config.EventViewChanged payload: the id(s) of the
// View(s) whose persisted fields just changed. Minimal by design — every
// consumer (T31's features/views) re-fetches via List() on this event
// firing (same "event as an invalidation signal" pattern D17's
// useSessionsQuery already established), so the payload only needs to
// identify what to refetch, not carry the full new state.
type ViewChangedDTO struct {
	IDs []string `json:"ids"`
}

// GroupChangedDTO is the config.EventGroupChanged payload: the owning
// View's id plus the id(s) of the Group(s) that changed (create/rename/
// delete/reorder/a group_members move all funnel through here).
type GroupChangedDTO struct {
	ViewID string   `json:"viewId"`
	IDs    []string `json:"ids"`
}

// ViewService implements task-board.md T27: persistence orchestration for
// Views and custom Groups over store.ViewDAO/store.GroupDAO (T24).
// Grouping/sorting/filtering COMPUTATION stays entirely client-side (D25)
// — every method here either stores or retrieves configuration, never
// derives it.
//
// Not directly in Wails' Bind list (D15 binding convention, D26 point 7's
// precedent) — internal/app.App holds a *ViewService and exposes thin
// delegating bound methods with disambiguating names (e.g. App.ListViews,
// not App.List, since SessionService already owns that name on the flat
// App binding namespace — same "GitStatus"/"ListProfiles" disambiguation
// precedent internal/git and internal/profile's App delegations already
// use).
type ViewService struct {
	ctx    context.Context
	views  *store.ViewDAO
	groups *store.GroupDAO
	emit   eventEmitter
}

// NewViewService constructs the production ViewService, backed by the real
// Wails event emitter. ctx defaults to context.Background() until
// SetContext is called (internal/app.App.Startup) — mirrors
// internal/session.SessionService's construction pattern (D15): a real
// Wails ctx isn't available until Wails' OnStartup hook runs, which is
// always after App.New() constructs this service.
func NewViewService(views *store.ViewDAO, groups *store.GroupDAO) *ViewService {
	return newViewService(views, groups, wailsEventEmitter{})
}

// newViewService is NewViewService with an injectable eventEmitter, so
// tests can drive every mutation without touching the real Wails runtime
// (mirrors internal/update's newChecker / internal/discovery's newScanner
// pattern).
func newViewService(views *store.ViewDAO, groups *store.GroupDAO, emit eventEmitter) *ViewService {
	return &ViewService{ctx: context.Background(), views: views, groups: groups, emit: emit}
}

// SetContext sets the real Wails-initialized context, so events emitted
// after this call reach the frontend instead of panicking a
// non-Wails-context call (D15). Stays reachable only from Go
// (internal/app calling into internal/view) — never appears in generated
// wailsjs bindings, since ViewService itself is never in Wails' Bind list.
func (s *ViewService) SetContext(ctx context.Context) {
	s.ctx = ctx
}

// List returns every View, each with its own custom Groups (and their
// members) attached, ordered by position ascending.
func (s *ViewService) List() ([]ViewDTO, error) {
	views, err := s.views.List(s.ctx)
	if err != nil {
		return nil, fmt.Errorf("view: listing views: %w", err)
	}

	dtos := make([]ViewDTO, 0, len(views))
	for _, v := range views {
		dto, err := s.toViewDTO(v)
		if err != nil {
			return nil, err
		}
		dtos = append(dtos, dto)
	}

	return dtos, nil
}

// Create creates a new View named name, appended at the end of the
// existing list (position = current View count). GroupingMode/SortMode
// default to folder/recent (store.ViewDAO.Create, design.md §7.2).
func (s *ViewService) Create(name string) (ViewDTO, error) {
	existing, err := s.views.List(s.ctx)
	if err != nil {
		return ViewDTO{}, fmt.Errorf("view: creating view %q: listing existing views: %w", name, err)
	}

	v := &store.View{Name: name, Position: len(existing)}
	if err := s.views.Create(s.ctx, v); err != nil {
		return ViewDTO{}, fmt.Errorf("view: creating view %q: %w", name, err)
	}

	s.emitViewChanged(v.ID)

	return s.toViewDTO(v)
}

// Rename renames View id to name.
func (s *ViewService) Rename(id, name string) error {
	v, err := s.views.Get(s.ctx, id)
	if err != nil {
		return fmt.Errorf("view: renaming view %s: %w", id, err)
	}

	v.Name = name
	if err := s.views.Update(s.ctx, v); err != nil {
		return fmt.Errorf("view: renaming view %s: %w", id, err)
	}

	s.emitViewChanged(id)

	return nil
}

// Delete removes View id. Per §9.4/§9.6 (explicitly called out in
// task-board.md T27), this ONLY removes the View's own row — cascading (FK
// ON DELETE CASCADE, enforced at the SQL level by store's migration, D26
// point 6) to exactly that View's own groups/group_members and nothing
// else. It NEVER touches a Session or History row and never signals any
// running session's process; store.ViewDAO.Delete has no code path that
// references the sessions table, and this method adds none either.
// Deleting a non-existent id is a no-op, not an error (matches
// store.ViewDAO.Delete's own idempotent semantics).
func (s *ViewService) Delete(id string) error {
	if err := s.views.Delete(s.ctx, id); err != nil {
		return fmt.Errorf("view: deleting view %s: %w", id, err)
	}

	s.emitViewChanged(id)

	return nil
}

// Reorder sets every named View's position to its index in ids, in one
// transaction (store.ViewDAO.Reorder) — either all requested positions
// land, or none do.
func (s *ViewService) Reorder(ids []string) error {
	if err := s.views.Reorder(s.ctx, ids); err != nil {
		return fmt.Errorf("view: reordering views: %w", err)
	}

	s.emitViewChanged(ids...)

	return nil
}

// UpdateLayout persists layoutJSON as View id's layout blob — the
// commit-on-drag-end write (D24): the frontend calls this exactly once per
// drag/resize gesture end, never per animation frame. This method treats
// layoutJSON as an opaque blob (D25) — it does not parse, validate, or
// otherwise understand the react-grid-layout shape, it only stores
// whatever the frontend sends.
func (s *ViewService) UpdateLayout(id, layoutJSON string) error {
	v, err := s.views.Get(s.ctx, id)
	if err != nil {
		return fmt.Errorf("view: updating layout for view %s: %w", id, err)
	}

	v.LayoutJSON = layoutJSON
	if err := s.views.Update(s.ctx, v); err != nil {
		return fmt.Errorf("view: updating layout for view %s: %w", id, err)
	}

	s.emitViewChanged(id)

	return nil
}

// UpdateGrouping persists View id's grouping mode. The actual re-cluster
// COMPUTATION happens client-side (D25) — this only stores which mode is
// active so it survives a restart.
func (s *ViewService) UpdateGrouping(id string, mode config.GroupingMode) error {
	v, err := s.views.Get(s.ctx, id)
	if err != nil {
		return fmt.Errorf("view: updating grouping for view %s: %w", id, err)
	}

	v.GroupingMode = mode
	if err := s.views.Update(s.ctx, v); err != nil {
		return fmt.Errorf("view: updating grouping for view %s: %w", id, err)
	}

	s.emitViewChanged(id)

	return nil
}

// UpdateSort persists View id's sort mode. Sort COMPUTATION happens
// client-side (D25).
func (s *ViewService) UpdateSort(id string, mode config.SortMode) error {
	v, err := s.views.Get(s.ctx, id)
	if err != nil {
		return fmt.Errorf("view: updating sort for view %s: %w", id, err)
	}

	v.SortMode = mode
	if err := s.views.Update(s.ctx, v); err != nil {
		return fmt.Errorf("view: updating sort for view %s: %w", id, err)
	}

	s.emitViewChanged(id)

	return nil
}

// UpdateFilters persists filtersJSON as View id's filters blob. Opaque —
// filter COMPUTATION happens client-side (D25), this method does not
// interpret filtersJSON at all.
func (s *ViewService) UpdateFilters(id, filtersJSON string) error {
	v, err := s.views.Get(s.ctx, id)
	if err != nil {
		return fmt.Errorf("view: updating filters for view %s: %w", id, err)
	}

	v.FiltersJSON = filtersJSON
	if err := s.views.Update(s.ctx, v); err != nil {
		return fmt.Errorf("view: updating filters for view %s: %w", id, err)
	}

	s.emitViewChanged(id)

	return nil
}

// --- Group CRUD (design.md §8.2 — custom grouping only) ---

// CreateGroup creates a new custom group named name inside View viewID,
// appended at the end of that View's existing groups (position = current
// count, scoped to viewID).
func (s *ViewService) CreateGroup(viewID, name string) (GroupDTO, error) {
	existing, err := s.groups.ListByView(s.ctx, viewID)
	if err != nil {
		return GroupDTO{}, fmt.Errorf("view: creating group %q in view %s: listing existing groups: %w", name, viewID, err)
	}

	g := &store.Group{ViewID: viewID, Name: name, Position: len(existing)}
	if err := s.groups.Create(s.ctx, g); err != nil {
		return GroupDTO{}, fmt.Errorf("view: creating group %q in view %s: %w", name, viewID, err)
	}

	s.emitGroupChanged(viewID, g.ID)

	return GroupDTO{
		ID: g.ID, ViewID: g.ViewID, Name: g.Name, Position: g.Position, Collapsed: g.Collapsed,
		Members: []string{},
	}, nil
}

// RenameGroup renames group id to name.
func (s *ViewService) RenameGroup(id, name string) error {
	g, err := s.groups.Get(s.ctx, id)
	if err != nil {
		return fmt.Errorf("view: renaming group %s: %w", id, err)
	}

	g.Name = name
	if err := s.groups.Update(s.ctx, g); err != nil {
		return fmt.Errorf("view: renaming group %s: %w", id, err)
	}

	s.emitGroupChanged(g.ViewID, id)

	return nil
}

// DeleteGroup removes group id. Its group_members rows cascade-delete at
// the SQL level (store.GroupDAO.Delete) — every session that was a member
// simply becomes "Ungrouped" in that View (design.md §8.2: no membership
// row anywhere in a View IS Ungrouped by definition); no Session or
// History row is ever touched, and no running session's process is ever
// signaled.
func (s *ViewService) DeleteGroup(id string) error {
	g, err := s.groups.Get(s.ctx, id)
	if err != nil {
		return fmt.Errorf("view: deleting group %s: %w", id, err)
	}

	if err := s.groups.Delete(s.ctx, id); err != nil {
		return fmt.Errorf("view: deleting group %s: %w", id, err)
	}

	s.emitGroupChanged(g.ViewID, id)

	return nil
}

// ReorderGroups sets every named group's position (scoped to viewID) to
// its index in ids, in one transaction (store.GroupDAO.Reorder).
func (s *ViewService) ReorderGroups(viewID string, ids []string) error {
	if err := s.groups.Reorder(s.ctx, viewID, ids); err != nil {
		return fmt.Errorf("view: reordering groups for view %s: %w", viewID, err)
	}

	s.emitGroupChanged(viewID, ids...)

	return nil
}

// SetGroupCollapsed persists group id's collapse UI-state (design.md
// §6.4: "Collapse state persists per View across restarts"). Only
// meaningful for CUSTOM groups — the only kind with a backing `groups`
// row (D25); derived groupings (folder/repository/profile/branch/status)
// have no row to persist against and collapse client-side-only for now
// (T31 scoping note, project-context.md log). Added alongside T27's
// original CRUD set — the brief's method list omitted a collapse-toggle
// bound method even though GroupDTO already carries a `Collapsed` field
// and store.GroupDAO.Update already persists it; same
// fetch-mutate-Update shape as RenameGroup.
func (s *ViewService) SetGroupCollapsed(id string, collapsed bool) error {
	g, err := s.groups.Get(s.ctx, id)
	if err != nil {
		return fmt.Errorf("view: setting collapsed for group %s: %w", id, err)
	}

	g.Collapsed = collapsed
	if err := s.groups.Update(s.ctx, g); err != nil {
		return fmt.Errorf("view: setting collapsed for group %s: %w", id, err)
	}

	s.emitGroupChanged(g.ViewID, id)

	return nil
}

// MoveToGroup moves session sessionKey — its folder_path, per D26, NOT a
// session ID (a session's id is a fresh UUID on every relaunch and
// wouldn't survive one) — into group groupID within View viewID, first
// clearing any custom-group membership it already had in that SAME View
// (design.md §8.2: "a card belongs to exactly one custom group at a
// time"). groupID == "" moves the session to Ungrouped (no membership row
// at all). viewID is required because store.GroupDAO.MoveMember scopes
// the "clear prior membership" step to one View at a time by design (D26
// point 5) — the same session can independently belong to a different
// custom group in a second View, and this call must never disturb that.
func (s *ViewService) MoveToGroup(viewID, sessionKey, groupID string) error {
	if err := s.groups.MoveMember(s.ctx, viewID, sessionKey, groupID); err != nil {
		return fmt.Errorf("view: moving %s to group %s in view %s: %w", sessionKey, groupID, viewID, err)
	}

	s.emitGroupChanged(viewID, groupID)

	return nil
}

// toViewDTO loads v's custom groups (and each group's members) and
// assembles the full ViewDTO returned to the frontend.
func (s *ViewService) toViewDTO(v *store.View) (ViewDTO, error) {
	groups, err := s.groups.ListByView(s.ctx, v.ID)
	if err != nil {
		return ViewDTO{}, fmt.Errorf("view: loading groups for view %s: %w", v.ID, err)
	}

	groupDTOs := make([]GroupDTO, 0, len(groups))
	for _, g := range groups {
		members, err := s.groups.ListMembers(s.ctx, g.ID)
		if err != nil {
			return ViewDTO{}, fmt.Errorf("view: loading members for group %s: %w", g.ID, err)
		}
		groupDTOs = append(groupDTOs, GroupDTO{
			ID: g.ID, ViewID: g.ViewID, Name: g.Name, Position: g.Position, Collapsed: g.Collapsed,
			Members: members,
		})
	}

	return ViewDTO{
		ID:           v.ID,
		Name:         v.Name,
		Position:     v.Position,
		GroupingMode: v.GroupingMode,
		SortMode:     v.SortMode,
		FiltersJSON:  v.FiltersJSON,
		LayoutJSON:   v.LayoutJSON,
		Groups:       groupDTOs,
	}, nil
}

func (s *ViewService) emitViewChanged(ids ...string) {
	s.emit.Emit(s.ctx, config.EventViewChanged, ViewChangedDTO{IDs: ids})
}

func (s *ViewService) emitGroupChanged(viewID string, ids ...string) {
	s.emit.Emit(s.ctx, config.EventGroupChanged, GroupChangedDTO{ViewID: viewID, IDs: ids})
}
