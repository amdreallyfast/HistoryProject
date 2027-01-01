# DESIGN.md — Living Design Document

This document captures the vision, architecture, and design decisions for the HistoryProject. It consolidates information from prior plan documents (now archived in `claudePlans/`), the codebase, and the project pitch. This is a living document — update it as the project evolves.

---

## Vision

History is all the events that have happened in the past. Many events happen at the same time but in different locations, and we often don't stop to think about it — in part because we may not be aware of many events beyond our own sphere, and partly because words alone can only describe one topic at a time, requiring significant effort to sort through historical writings just to get a simple summary.

This project combines **historical event summaries**, an **interactive 3D globe**, and an **explorable timeline** to help users visualize where and when events occurred. The goal is to give users a better understanding of events going on in the world and how close they were to each other in space and time, which could help us better understand how people lived and thought.

The same model could also be used for fictional worlds (D&D campaigns, Star Wars canon, etc.) — anywhere spatial and temporal relationships between events matter.

**UI Mockup:** See `HistoryProjectUIMockup.png` in the project root. The mockup shows:
- **Left panel:** Search with title input, date range (From/To), and a results list
- **Center:** 3D globe with event pins and labels
- **Right panel:** Event details (title, date range, description text, sources list, "New source" input, Save button)
- **Bottom:** Timeline bar showing events plotted by date, with labels and connecting dots

**Figma:** https://www.figma.com/file/CWC9qvbeZaZbEf8EZQ4b5Y/HistoryProject?node-id=0%3A1

---

## Architecture Overview

### Full-Stack Structure

```
HistoryProject/
  npmfrontend/     React + Vite frontend (Three.js, Redux Toolkit, TanStack React Query, Tailwind CSS)
  WebAPI/          ASP.NET Core (.NET 10) backend (Entity Framework Core, SQL Server)
```

The frontend is the primary development focus. The backend is wired up and serving as the primary data source. Redux holds session/edit state.

### Frontend Layout (App.jsx)

Glass panels floating over a full-window globe (2026-12, claudePlans/13; mock-up https://claude.ai/artifact/Lek9Nn1ay9LGVeYsX8LyRY). The 3D canvas fills the window; a `pointer-events-none` overlay grid (300px | free | 380px, timeline row across the bottom) holds the panels, each of which takes the mouse back, so the empty middle cell passes input through to the globe.

| Section | Component | Purpose |
|---------|-----------|---------|
| Behind everything | `GlobeSection/GlobeSectionMain` | 3D globe with pins, regions, raycasting; centered on the free middle cell by `ViewOffset` (camera `setViewOffset`), so it sits between the panels |
| Left panel | `SearchSection/SearchSectionMain` | Search form (fixed) and results list (scrolls): up to 100 random events, each with its color swatch and years |
| Upper right corner | `Account/AccountToolbar` | "Sign in", or the signed-in name. At 40% opacity with no background until hovered or focused, then solid with the account menu, which hangs over the details panel. Hovering opens the menu until half a second after the cursor leaves; a click on the bar keeps it open until a click elsewhere, Esc, or the bar again. While open, an invisible 20px margin counts as the menu and takes clicks. The account windows (`AccountDialog`) open in the same corner |
| Right panel, below the account bar | `DetailsSection/DetailsMain` | Event details — switches between Display and Edit modes; Display mode includes a revision browsing table |
| Bottom panel | `Timeline/Timeline` | Loaded events as colored blocks on a time axis, with titles where they fit and link lines between them; grows up to 25vh, then scrolls; wheel zooms, drag moves; clicking a block selects the event, clicking a line highlights it |

**Panel look (`.glass` in `index.css`):** dark tint at `--glass-rest` (0.35) opacity, `--glass-focus` (0.6) while hovered or focused (`:focus-within`), `--glass-editing` (0.88) on the details panel for as long as an event is being edited (user request 2026-12-31), `backdrop-filter: blur(var(--glass-blur))` (3px), faint 1px border. Started at 0.55 / 0.82 / 14px; the user found that blur smeared stars into big faint blobs and asked for more transparency and less blur (2026-12-19). See Styling Conventions.

---

## Data Model

### Event

An event represents something that happened at a place and time. Events support **revision tracking** — each edit creates a new revision with the same `eventId` but an incremented `revision` number.

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| eventId | int | yes | Shared across all revisions of this event |
| revision | int | yes | Incremented on each edit |
| revisionAuthor | string | yes | Public name of whoever created this revision. The server takes it from the login and links the account in `RevisionAuthorId` (null for revisions from before accounts) |
| title | string | yes | |
| summary | string | no | |
| eventIsCreationOfSource | bool | no | If true, this event IS the creation of a source document |
| sourceRecord | object | source events | What the source is (claudePlans/18): its own `title`, `kind` (`Modern`, `Ancient`, `Object`), `isbn`, `noIsbnAvailable`, `checkAt` (library record, DOI, or museum and catalog number) and `authors` in order. Table `SourceRecords`, one row per revision, sharing the event's key. ISBN is stored without hyphens; the frontend shows its official dashes (`formatIsbn`). `kind` is null on sources from before 2027-01-01 without an ISBN, until their next edit |
| eventTime | object | yes | `{ earliestYear, earliestMonth, earliestDay, latestYear, latestMonth, latestDay }` |
| primaryLocation | object | yes | `{ lat, long }` — the pin on the globe. Every event has one; `Create`/`Update` return 422 without it (2026-12) |
| regionBoundaries | array | no | Array of `{ lat, long }` defining the event's geographic region. Empty = a precise point event; otherwise at least 3 points (2026-12) |
| citations | array | conditional | The source events this one relies on. At least one, except on a source event |
| sources | array | no | Sources typed in before citations existed. Read-only |
| tags | array | no | Strings for categorization |
| eventImage | object | no | Image binary data |

### Event Time

Every event, sources included, uses the same time representation: an **earliest possible** and **latest possible** date. Each bound has year (required), month (optional), and day (optional). When earliest equals latest, the time is exact.

**Comparing partial dates.** A bound with a missing month or day is a span, so comparisons read it as widely as possible: an *earliest* bound as the start of its period (missing month → 1, day → 1), a *latest* bound as the end (month → 12, day → 31). A check only fails when every reading of the dates is impossible. One implementation per tier, `npmfrontend/src/dates/partialDate.js` and `WebAPI/Validation/PartialDate.cs`, both checked against the same cases in `npmfrontend/tests/fixtures/partialDateContract.json`. Day 31 for every month is a simplification; real month lengths belong to the `JulianCalendar` item.

**A source can't predate its event.** For every source, the event's earliest date must be on or before the source's latest date. Otherwise the editor shows an error on that source and blocks Submit, and `Create` returns 422. Overlapping ranges are allowed on purpose (they are planned to raise an "uncertain" flag, a separate design item), and so is an event that ends before its source begins. Stored revisions aren't re-checked; editing one that breaks the rule shows the error until the dates are fixed. The rule doesn't apply to an event that is itself a source, because an edition cites its older original. Plan: `claudePlans/10.SourceBeforeEventValidation.md`.

```
eventTime: {
  earliestYear: -776,  earliestMonth: 7,  earliestDay: null,
  latestYear: -776,    latestMonth: 7,    latestDay: null
}
```

Negative years represent BCE. This structure supports uncertainty ("sometime between 500 and 600 CE") and precision ("March 15, 44 BCE, exact").

An **"Exact date" checkbox** toggles a single-date entry. It has no dedicated column: while checked, the editor mirrors the earliest bound into the latest bound (`EditDateRange.jsx`), so an exact date persists as `earliest == latest` (which `convertTimeRangeToString.jsx` renders as a single plain date rather than a range). On load, an event whose bounds are equal (with a year present) opens in exact mode; a blank new event opens in range mode. Required fields are unchanged — year only, with unknown month/day, still submits in either mode. See `isExactDate` in `detailRestrictions.jsx`.

**Months and days show two digits** ("03") in the editor, as they do in the details panel (`dates/twoDigits.js`). The field being typed in shows exactly what was typed until the user leaves it. This is display only: the stored text doesn't change, and an invalid value stays as typed. Years are never padded. A BC year is typed as a negative number, and every displayed date writes it without the minus ("100/07/12 BC"). The placeholders are just YYYY, MM and DD, because longer ones were cut off; one line above the boxes carries the hints.

### Citations

A source is an event that is the creation of a source, and other events cite it (`claudePlans/17.SourcesAsEvents.md`). A citation (`EventCitation`) belongs to one revision of the citing event:

| Field | Type | Required | Notes |
|-------|------|----------|-------|
| sourceEventId | guid | yes | The source's `EventId`, not one revision, so a correction to the source shows everywhere |
| sourceRevision | int | yes | The source's newest revision when it was first cited: what the author relied on. Set by the server and carried from revision to revision |
| link | string | yes | `SupportedBy`: a reason to believe the event. `DrawsOn`: what the work studied, only on a source event and never a reason (claudePlans/18). `SupportedBy` when not sent |
| where | string | no | Location within the source (page, chapter, etc.) |
| source | object | read only | The source's newest title (its own, not its event's), kind, authors, ISBN, where to check it, and dates, added on every read |

- **Search is the only way in.** `SearchSources` matches every word against titles and authors, or an ISBN in either length. When a source isn't there, "Not listed? Enter a new source" saves the event as the draft and opens a new source event; after submitting it, "Return to draft" adds it.
- **Links can't break.** There is no foreign key, since revisions share an `EventId`, so `Validation/Citations.cs` checks instead: a cited event must be a source, an event that others cite can't stop being one, and `Delete` refuses (409) an event that any revision of another event cites.
- **Support never goes in a circle** (claudePlans/18). `Create` refuses a "supported by" link to a source that the event itself supports, directly or through others, and names the path. The editor says the same while you edit (`supportCircle.js`, same wording as `Citations.cs`) and offers "Move it to Draws on". Only links on newest revisions count. Two submits at the same moment could still make a circle, so everything that follows the links stops at a source it has already visited.
- **Dates are checked by link.** A supporting source can't be older than what it supports. A work can't draw on one written after it.
- **"Supported by"** (`SupportingSource.jsx`) is the one name for what backs an event: on its page, in its editor, on source pages and on the timeline's lines. An ordinary event's page adds "Why trust this?" as a hint under the heading; until 2027-01 that was the heading. Each opens to show what supports it, one level at a time, down to an ISBN or a place to check. It loads `GetSupport` when first opened. A source event also shows "Draws on".
- **Order.** In the editor a source you add goes on top of its list, next to the button. Everywhere else sources are sorted by title (`sortByTitle.js`), so the stored `OrderIndex` only keeps the editor's order.
- **"Supports" and "Used by"** (`DisplayCiting.jsx`) are the other side of the two links, on a source's page: the events it supports, and the works that drew on it. They are worked out on read from the newest revisions (`GetCiting`), never stored, and hidden while empty. Adding one kind of link never adds the other: that a work studied a source doesn't make it evidence for that source's date (user decision 2027-01-01).
- **Duplicate ISBNs** are pointed out in the editor but allowed.
- **Typed-in sources** (`EventSource`) from before are kept with their revisions and shown as "Not linked to a source event". `Create` accepts no new ones. The editor offers to find each one; those not found are not in the new revision.

### Event Types

- **Creation of a source** (`eventIsCreationOfSource`): needs no source of its own, but may be supported by others and draw on others. Has a source record: title and kind required, and on a modern work an ISBN or "No ISBN available". Every source must end somewhere that can be checked without this app: a modern work without an ISBN and an object need "where to check it", and an ancient text needs that or a supporting source. The editor suggests the event title from the source title (`Publication of`, `Writing of` or `Creation of "X"`, by kind) until the user edits it, and adds the tag `source`. Started by "Create Source", or by checking "creation of a record".
- **Everything else**: requires at least one citation.

**ISBN check:** 13 digits starting 978 or 979, or 10 characters, with a correct check digit. One implementation per tier, `npmfrontend/src/isbn/isbn.js` and `WebAPI/Validation/Isbn.cs`, both checked against `npmfrontend/tests/fixtures/isbnContract.json`. `Create` drops the source record from an event that isn't a source and the ISBN from one that isn't a modern work, and "No ISBN available" wins over an ISBN sent with it. The editor hides a typed ISBN while the box is checked, and brings it back if it is unchecked.

### Drafts

An unfinished event can be saved, valid or not, and resumed later (`claudePlans/17.SourcesAsEvents.md`). One per account, enforced by using the account's id as the primary key of `EventDraft`. Drafts are separate from `Events`, so they never show up in searches and no event rules apply.

- **Private:** `DraftController` (`api/Draft`: get, `Content`, save, discard) only ever works on the signed-in account's draft.
- **Never overwritten silently:** each save gets a new `Version`. A save names the version it may replace; otherwise the backend answers 409 with the existing draft, and the editor asks.
- **Content** is the editor's state as JSON, written and read only by `Edit/draftContent.js`. New fields need a default for older drafts. A newly chosen image is stored next to it; an unchanged one is only referred to.
- **Ends** on submit or discard, not on resume. Leaving the editor asks only about edits that aren't in the draft (`hasUnsavedEdits`).
- **Edits of an existing event:** resuming says if the event got a newer revision after the draft was saved.
- **UI:** "Save draft" in the editor and in the discard prompt; a "Resume draft" card (`DraftCard.jsx`) in the empty details panel. The card is a first experiment.

### Revision Tracking

Current approach: **full snapshot per revision**. Each edit appends a complete new event object with `revision + 1`. The frontend filters to show only the latest revision per `eventId`.

For the backend (future):
- **Temporal tables** (SQL Server built-in) are the recommended approach — automatic row history with zero app code
- The existing backend model already has a `Revision` field on `Event`

---

## Frontend Architecture

### State Management (Redux Toolkit)

| Slice | Reducer Name | Purpose |
|-------|-------------|---------|
| `stateSliceEvent` | `eventReducer` | All events collection + selected event tracking |
| `stateSliceSelectedEvent` | `selectedEventReducer` | Full data of the currently selected event (feeds Display components) |
| `stateSliceEditEvent` | `editEventReducer` | Event data being edited (feeds Edit components) |
| `stateSliceMouseInfo` | `mouseInfoReducer` | Mouse position, raycasting intersections, hover states |

Key design: Edit and Display use **separate Redux slices**. Editing copies data from the selected event into the edit slice. On submit, a new revision is appended to `allEvents`.

### Display vs Edit Mode

`DetailsMain.jsx` switches between:
- **`DisplayEvent`**: Read-only view of the selected event, with an "Edit" button. Shows the latest revision by default. Prior revisions are accessible via a clickable table of entries — selecting one updates both the details panel and the globe to reflect that revision. (A visual "stack of cards" redesign is a planned future enhancement.)
- **`EditEvent`**: Full edit interface with sub-components for each field group

The app starts in display mode (`editModeOn: false`). Entering edit mode copies the selected event into the edit slice. Canceling discards changes. Submitting creates a new revision.

**Leaving the panel** (claudePlans/14): an X in the fixed top bar (`PanelHeader`) deselects the event in display mode and leaves the editor in edit mode, like Cancel. If there are unsaved changes, `DiscardPrompt` asks in the page (never the browser's `confirm()`); without changes nothing asks. The X, Cancel, and clicking another event in the list or timeline all use it: `requestExit({ eventId? })` sets `pendingExit` in the edit slice, and Discard ends edit mode and goes on to that event through `pendingGlobeEventSelection`.

**Change detection**: Submit is disabled when the edit state matches the original event (deep comparison, `Edit/editHasChanges.js`). The discard prompt uses the same check. A new event counts as changed once something besides its first pin is entered.

**Image**: "unchanged" means both the bytes and the backend image Id are. Removing an image clears both, because an image loaded by Id has no bytes to compare. Submitting then sends neither `EventImage` nor `ExistingImageId`.

**Deselection**: Clicking an already-selected search result or globe region again deselects the event — the details section returns to "no event selected".

**Edit mode globe behavior**: While editing, all other events' display regions and pins render in gray and are non-interactive (hover suppressed, clicks blocked). The event being edited shows its display region as a blue ghost for visual reference. Clicking on other regions or search results during edit doesn't switch events silently: regions do nothing, and search results go through the discard prompt.

### Component Organization

```
DetailsSection/
  DetailsMain.jsx           — Mode switch (Display vs Edit)
  ReturnToDraft.jsx         — After entering a source for a draft: back to the draft
  Display/
    DisplayEvent.jsx        — Container for all display sub-components
    DisplayEventHeader.jsx  — Title + tags (read-only)
    DisplayEventType.jsx    — "Is creation of source" indicator
    DisplayEventImage.jsx   — Event image
    DisplayEventTime.jsx    — Formatted time range
    DisplayEventRegion.jsx  — Location coordinates
    DisplayEventSummary.jsx — Summary text
    DisplayEventSources.jsx — Cited sources; clicking one opens it
    DisplayEventSource.jsx  — A source typed in before citations
    SupportingSource.jsx    — One step of "Supported by", opens to what supports it
    DisplayCiting.jsx       — "Supports" and "Used by" of a source
    EventLink.jsx           — One line of a list of events
    CheckIt.jsx             — "Check it yourself": ISBN and place to check
    DisplaySourceAuthor.jsx
    DisplaySourcePublicationTimeRange.jsx
  Edit/
    EditEvent.jsx           — Container + Submit/Cancel
    EditEventHeader.jsx     — Title + tags editing
    EditEventType.jsx       — Source creation checkbox
    draftContent.js, useDraft.js — Saving and resuming a draft
    EditSourceFields.jsx    — kind, title, ISBN, where to check it and authors of a source
    EditEventImage.jsx      — Image upload, Delete button on the preview
    EditEventTime.jsx       — Event's date range (uses EditDateRange)
    EditDateRange.jsx       — Shared date range editor with the "Exact date" toggle
    editValidation.js       — The one list of what is wrong with the edit
    editHasChanges.js       — Does the edit differ from the loaded event
    DiscardPrompt.jsx       — "Discard your changes?"
    EditEventRegion.jsx     — Region boundary management
    EditEventSummary.jsx    — Summary textarea
    EditEventSources.jsx    — "Supported by", and "Draws on" of a source
    SourceSearch.jsx        — Finds a source event to cite
    EditCitation.jsx        — One cited source: "where in source", remove
    detailRestrictions.jsx  — Validation rules
  convertTimeRangeToString.jsx — Time formatting utilities
  RoundFloat.jsx
```

### 3D Globe (GlobeSection/)

The Three.js scene hierarchy:

```
GlobeSectionMain          — Canvas (frameloop="demand"), camera (PerspectiveCamera), OrbitControls, mouse events
  RedrawTriggers          — What makes the on-demand Canvas draw a frame (see below)
  ViewOffset              — Centers the globe on the free area between the panels
  Scene                   — Frame-by-frame raycasting, mesh management
    Globe                 — Earth sphere with custom GLSL shaders (vertex + fragment in src/assets/shaders/)
    Stars                 — Background star field
    EditableRegion        — Edit-mode pins + region mesh (only rendered when editing)
      EditPinMesh         — Draggable pin with bounding box, connected to editState + mouseState
      EditRegionMesh      — Region mesh from edit state boundary pins
    DisplayRegion         — Display-mode pins + region mesh (one per search result, props-driven); supports hover detection and click-to-select via raycaster
      DisplayPinMesh      — Static pin, hover highlight, no Redux
      DisplayRegionMesh   — Static region mesh from props
```

**Key design decisions:**

- **Separate Edit and Display pin/region components**: Originally attempted a single component, but edit pins need bounding boxes, drag handling, and Redux integration while display pins are static and props-driven. Splitting avoids conditional complexity.

- **Extracted geometry utilities**: `regionMeshGeometry.js` contains `EarClipping`, `MeshSubdivider`, `rescaleToSphere`, and `generateRegionMesh` — pure geometry functions shared by both `EditRegionMesh` and `DisplayRegionMesh`.

- **Pin sizing**: Display pins are ~0.25x the scale of edit pins (defined in `constValues.jsx` as `displayPinMeshInfo` vs `pinMeshInfo`).

- **Pin scale follows camera zoom (2026-09).** Edit pins (primary and boundary) are scaled by camera distance so they hold a roughly constant *apparent* size — `pinZoomScale.js`, tuned by `pinZoomScaleInfo` in `constValues.jsx`, applied in `EditPinMesh`. Without it, pins are a fixed world size, so zooming in grows them on screen exactly as fast as the gaps between them and never helps separate crowded boundaries. That is a hard blocker for **Subdivide**: at the default region, 8 boundary pins sit ~0.55 world units apart while a pin's bounding box (the raycast grab target) is ~0.17 wide, so doubling to 32 pins drops spacing to ~0.14 and the targets overlap. It is applied as an **object** scale, not by re-baking geometry — the mesh origin is already the surface point, so a uniform scale shrinks the pin and its standoff together, and it multiplies on top of the baked geometry scale. `referenceDistance` is the camera's initial Z (25), so the default view renders exactly as it did pre-change. Three.js raycasting honours `matrixWorld`, so the hit target shrinks with the pin. Display pins are deliberately excluded (already ~0.25x, and dimmed during editing).

- **Render on demand (2026-12, claudePlans/13).** The Canvas draws only when something changes; an idle globe draws nothing (asserted by `globe-render-on-demand.spec.ts` via `__globeTest.frameCount()`). R3F redraws on its own when React changes a three.js object's props and when OrbitControls moves the camera (damping included). `RedrawTriggers` adds pointer/wheel input over the canvas (hover highlighting and pin/region drags run in `useFrame`) and the app state those `useFrame`s or material-recoloring effects read (event, edit, sources, selected-event slices; hover and selected location/event ids). **Not every Redux change:** anything a `useFrame` writes back to the store every frame would keep it drawing forever. Scene's hover raycast therefore writes only when the hit changes beyond a sub-pixel tolerance (`sameIntersections`, 1e-3 world units): OrbitControls' damping nudges the camera by ever-smaller amounts that never reach exactly zero. A new per-frame dispatch is a regression to watch for; the idle spec catches it.

- **Render quality on software rasterizers (2026-12).** `Layout/renderQuality.js` reads the WebGL renderer once at startup. On SwiftShader / llvmpipe / "Software" (the dev VM, headless test browsers) it removes the panels' backdrop filter entirely (`html[data-glass-blur="off"]`; note `blur(0px)` is *not* free, it still reads back the canvas under every panel each frame) and renders the canvas at 0.7 DPR. Real GPUs get full blur and the device pixel ratio. `?blur=on|off` and `?dpr=<n>` override. Measured on SwiftShader at 1920×1080, rotating: old layout 46 fps; new layout 44 fps (auto settings), 21 fps with blur forced on; idle 0 frames.

- **Mesh names and group names**: Centralized in `constValues.jsx` for raycaster identification.

- **Surface-mesh radius offsets are hand-tuned, and absolute.** Four values stack the concentric surface meshes so they don't compete in the depth buffer: `globeInfo.radius` 5 (the globe), `globeInfo.radiusToRegionMesh` 5.1, `DisplayRegionMesh` at `sphereRadius + 0.01`, and `EditRegionMesh` at `sphereRadius + 0.1`. Without the separation, pieces of the region mesh z-fight with the globe surface and with each other and visibly clip. The *ordering* additionally encodes raycast priority — the edit region sits above the display region specifically so the raycaster hits it first during editing. These are empirical constants, chosen by eye. Note that they are **absolute offsets, not fractions of the body's radius**, so they do not survive a change of scale: scaling the globe up (for higher-detail zoom) or adding other planetoids (moon, etc.) will require re-deriving them, most likely as ratios. Cross-ref the `[discussion]` TODO on planet texture/mesh resolution.

### Pin Movement (Click-and-Drag)

Pins cannot be moved by simply rotating their quaternion (the pin was created at the origin, translated to the surface, then rotated — so quaternion rotation just spins it in place). Instead:

1. Calculate vector from earth origin to pin position
2. Apply a quaternion rotor derived from cursor movement over the globe surface
3. Apply a second quaternion rotor compensating for the offset between the raycaster's globe intersection and the bounding box intersection
4. Set the pin mesh position to the rotated vector

For **region boundary pins**, movement increments a counter (`regionBoundaryPinHasMoved`) that triggers region mesh regeneration without recreating pin meshes.

For **whole region movement**, the region mesh vertices are recalculated from the moved boundary pins rather than transformed — because the geometry is calculated via spherical math, transforms would double-apply.

**Per-frame rotor sharing (drag perf, 2026-06).** During a drag the per-frame rotor does **not** flow through Redux — it lives on a module-level mutable `THREE.Quaternion` in `GlobeSection/sharedDragRotor.js`. `MouseHandler.useFrame` writes it each RAF; `EditPinMesh.useFrame` and `EditRegionMesh.useFrame` read it within the same RAF. Routing the rotor through `dispatch` + `useSelector`/`useEffect` left consumers reading the previous render's value (and `EditPinMesh`'s `useEffect` fired after R3F had already painted), so the rendered mesh trailed the cursor by 1–2 frames — imperceptible at 60 Hz, painful on a slow VM. Correctness depends on R3F running `useFrame` callbacks in mount order: `MouseHandler` is mounted before `EditableRegion` in `Scene.jsx`, so the write happens before the reads. Redux's `editState.clickAndDrag` still carries the "drag active" flag, mesh identity, and `initialOffsetQuaternion`; only the per-frame rotor value moved out.

**Live single-pin polygon tracking (drag perf, 2026-06).** `EditRegionMesh.useFrame` handles two drag kinds. *Whole-region* drag rigidly rotates the cached triangulation in place (no re-triangulation). *Single boundary-pin* drag genuinely reshapes the polygon, so it rebuilds the fill each frame: it reconstructs the live boundary (the drag-start `regionBoundaries`, frozen by the rotor-sharing scheme above, with only the dragged marker rotated by the shared rotor) and re-runs `generateRegionMesh` into the Step-1 pre-allocated buffers via a shared `writeRegionMesh` helper (also used by the `regionBoundaries` commit path). The wireframe stays hidden during drag — Drei's `<Line>` rebuilds its geometry from the `points` prop, so keeping it live would force a React re-render per frame or leave stale lines floating off the moving fill; it snaps back on mouse-up. Winding validation runs live, so Submit is gated mid-drag.

**Typing coordinates (2027-01).** In the editor's "Where" list, clicking a pin's coordinates opens two boxes (`EditLocationRow`, `LatLongEditor`). Enter, or Tab out of the longitude, applies both; Escape, or going anywhere else on the page, discards them, with a brief red glow if anything was typed. Switching to another window does not discard, so the coordinates can be looked up. Out-of-range or non-numeric values keep the boxes open with an error (`latLongInput.js`). A value that wasn't changed keeps its full precision, not the 4 decimals shown. The location is stored under the same id, and `EditPinMesh` moves its meshes whenever its stored location changes, whatever changed it.

**Centering the view (2027-01).** `cameraStateActions.centerOn({ lat, long })` swings the camera around the globe to look straight at a location, at the same zoom (`CameraCentering`; it jumps if the system asks for reduced motion). Used when the primary pin's coordinates are typed, when the "Where" heading is clicked (display and edit mode, `WhereHeading`), and when an event is picked anywhere but on the globe: in the search results, on the timeline, or by opening a source or citing event from the details panel, including by way of the discard prompt. Left alone: clicking an event on the globe (it is already in view), deselecting, selecting a link line or a tag, opening another revision, dragging a pin, and typing a region point. An event without a location has nothing to center on.

**Subdivide: doubling a boundary ring (2026-09).** The Subdivide button in `EditEventRegion` (the edit-mode "Where" panel) doubles the boundary point count in one press, inserting a point between each adjacent pair and wrapping last→first. `regionSubdivide.js` holds the pure function; the button dispatches the existing `setRegionBoundaries` rather than adding a reducer, following `EditableRegion`'s pattern and keeping `uuid()` generation out of the reducer. Everything downstream reacts on its own — pin recreation is keyed on `regionBoundaries.length`, `EditRegionMesh` re-triangulates, `hasChanges` sees the new length — and the backend is untouched.

The inserted point is the chord midpoint `(A+B)/2` renormalised to the sphere. Because that is a linear combination of A and B it lies in the plane through the globe origin containing both, so renormalising lands it **exactly** on the great-circle arc midpoint. Existing points are passed through by reference, so subdivision is **purely additive**: the authored boundary curve does not move. (Rendered-shape change is nil for the default region — `MeshSubdivider` already split those edges — and bounded in general by the sagitta of an unsubdivided chord, ~0.002 world units.)

**No undo.** The Command-pattern TODO is unstarted, so Subdivide is one-way within an edit session; backing out means cancelling the edit. `regionInfo.maxBoundaryPoints` (128) caps the ring — not for pin overlap, which is accepted as the user's responsibility now that pins scale with zoom, but because `EditRegionMesh.useFrame` re-runs `EarClipping` + `MeshSubdivider` on **every frame** of a single-pin drag and ear-clipping is superlinear in point count.

**Measured, and it is the hardware (2026-09-06):** on the dev VM, dragging a boundary pin is sluggish even at the default 8-point ring and lags badly at the 128-point cap; on a normal desktop it is fine. That VM is a Standard D8s v3 with **no GPU**, so Chrome falls back to software rasterization (SwiftShader/ANGLE — check `chrome://gpu`). The "slow at 8 pins" case is the useful signal: with 8 points the triangulation is trivial, so the bottleneck is **fill rate**, not geometry — a CPU rasterizing the large translucent region fill plus the atmosphere shader. Accepted as-is; the cap stays at 128. Note the implication for future work: throttling the per-frame re-triangulation would help very little, because triangulation is not what is costing the frames. Also note that the global Subdivide is a blunt instrument — it doubles the whole ring, spending the point budget and the frame cost on stretches that need no detail — which is why a *local* subdivide around a selected pin is queued as the follow-on.

Antipodal or near-antipodal neighbours are skipped with a `console.error`: their midpoint is the zero vector, and `rescaleToRadius` would produce `sphereRadius/0 = Infinity` then `0 * Infinity = NaN`. A NaN position is worse than a throw — it makes the geometry's `boundingSphere` NaN, every frustum test then fails, and the mesh vanishes silently. The visible tell for that class of bug is a `NaN, NaN` row in the "Where" list.

**Drag identity: one key, `locationId` (2026-09).** `locationId` is the single key identifying "which pin is being dragged", stamped once onto the pin's bounding-box mesh in `EditPinMesh`'s bounding-box `useEffect`. It equals `spherePoint.id`, which is also `regionBoundaries[].id` in `stateSliceEditEvent`. Four consumers match on it: `EditPinMesh.useFrame` (which pin moves), `EditRegionMesh.useFrame` (which boundary vertex reshapes the live polygon), `MouseHandler` (pin selection), and `Scene.buildIntersection` (hover / raycast snapshot). `EditPinMesh` previously matched on mesh `uuid` instead — two schemes for one drag, so a pin created without a `locationId` (the failure mode the planned Subdivide button would introduce) still moved under the cursor while the polygon fill silently froze at its drag-start shape. Unified on `locationId` because three of the four consumers already used it and `EditRegionMesh` has no access to pin mesh uuids; the reverse would have needed a uuid→boundary lookup table. `MouseHandler.enableClickAndDrag` `console.error`s when a drag starts on a pin bounding box with no `locationId`, so the invariant fails loudly (logged, not thrown — a user should never lose the globe over it). **Any new code creating boundary pins must supply a `spherePoint` with an `id`.**

**Drag hot-path guarantees (2026-09).** The single-pin branch re-triangulates per frame, so three things keep it cheap. (1) *Rotor-unchanged skip*: `MouseHandler` rewrites the shared rotor every RAF the cursor is over the globe, but the value only changes when the cursor moves — `EditRegionMesh` caches the last rotor it consumed and returns early on an unchanged one, so holding a pin still costs nothing. (2) *Scratch vectors*: the per-frame `THREE.Vector3` allocations in both branches are hoisted to module scope (safe because `EditableRegion` mounts exactly one `EditRegionMesh` per edit session). (3) *Bounded bounding sphere*: `computeActiveBoundingSphere` covers only the live prefix of the fixed 4096-vertex buffer, instead of `geometry.computeBoundingSphere()` walking the zeroed tail sitting at the globe center. Note the coupling — the whole-region branch never updated the sphere and got away with it *because* that tail inflated it; now that it is tight, that branch rotates the drag-start center by the rotor (rigid rotation, radius unchanged), or a region rotated away and back could be wrongly frustum-culled mid-drag. The pure helpers live in `Region/regionDragGeometry.js` with Vitest coverage in `regionDragGeometry.test.js` — Playwright cannot drive a globe drag, so that is where the drag logic is tested.

### Coordinate System Notes

- Globe lat/long to XYZ: `convertLatLongXYZ.jsx`
- Mouse coordinates: normalized to [-1, +1] screen space for the raycaster
- Y-axis is inverted between React canvas events and Three.js/OpenGL

### Search Flow

1. The page loads a random sample on startup; after that, the user clicks Search (or Shuffle). The text and year inputs are captured but not applied yet. While a load is in flight the Search button shows a spinner ("Loading…") and a status line notes the server may be waking up; only the newest request updates the list.
2. `SearchSectionMain` fetches `GetRandom/100` (`getRandom` in `api/historyEventApi.js`): up to 100 random events, latest revision each, no image bytes. Revisit with "event of the day" / real search once there is more data.
3. `useLoadedEvents` (shared by search and timeline) takes the latest revision per `eventId`, sorts by title, and gives each event a color from `EVENT_COLORS` by position (10 hues, repeating).
4. All events render as `DisplayRegion` components on the globe and as blocks on the timeline.
5. Clicking a search result, a timeline block or a globe region selects the event, populating Display components; clicking the already-selected event deselects it. Timeline and globe clicks go through `mouseInfoReducer.pendingGlobeEventSelection`, which `SearchSectionMain` handles, so all three share one selection path (edit-mode guard included).

---

## Backend Architecture (WebAPI/)

### API Endpoints

Controller: `HistoricalEventController` at `api/HistoricalEvent/`

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `GetLatestRevision/{eventId}` | GET | Latest revision of an event |
| `GetAllRevisions/{eventId}` | GET | Full revision history |
| `GetSpecificRevision/{eventId}/{revision}` | GET | Specific revision (filters on `EventId`; filtered on the `Id` PK until 2026-10 and could not work as documented) |
| `GetFirst100` | GET | First 100 events (latest revision each; image Id stubs, no bytes). No longer called by the UI; kept for live-E2E |
| `SearchSources?text=` | GET | Up to 20 source events (newest revisions) by title, author or ISBN, sorted by title |
| `GetSupport/{sourceEventId}` | GET | A source and every source that supports it, directly or not, each once, as a flat list with links (empty if it isn't a source) |
| `GetCiting/{sourceEventId}` | GET | The events whose newest revision cites a source, each with its kind of link |
| `GetRandom/{count}` | GET | `count` random events (clamped 1..100), same contract as `GetFirst100`. Picks Ids first, then loads them: a random `ORDER BY` can't be used with split queries |
| `GetEventOfTheDay` | GET | Random/featured event |
| `Create` | POST | New event or new revision; server assigns Revision/Id/timestamp |
| `Update` | PUT | Update (new revision) |
| `Delete/{eventId}` | DELETE | Hard-delete whole event (all revisions + children); dev/test only |

### Input Validation — the client is untrusted (2026-10)

`Validation/EventValidation.cs` holds every rule that needs only the event itself, and
`Validation/Citations.cs` those that need the database (the cited sources). `Create` runs both and
`Update` the first. Each turns a non-null result into a **422 whose body is the
reason** (the string is shown to the user, so messages name the offending field, boundary point,
or source). Covers: Title/Summary present, primary location present, region empty or 3+ points, image bytes (PNG/JPEG
signature + 5 MB cap), coordinate ranges and finiteness, list caps, region winding, and calendar
field ranges.

**Why it exists.** The frontend is user-loaded JS: every client-side guardrail can be removed in
devtools and arbitrary data POSTed. **What it is not: access control.** That is the login that
writing requires since 2026-12 (see "Accounts" in the Design Decisions Log). This is damage
limitation and data integrity for whatever a signed-in client sends.

**Server authority over identity.** `Create` assigns `Revision` (max + 1 for the EventId), `Id`,
and `RevisionDateTime` itself and discards whatever the client sent; a unique index on
`(EventId, Revision)` enforces it at the database. What a forged revision breaks is *ordering*,
not confidentiality: `GetFirst100` and the frontend's `getLatestRevisions` both pick the maximum
revision per EventId, so a revision numbered 99999 would pin itself as "latest" permanently. The
fix is not validating the client's number but refusing to accept it. **`EventId` is the one
identity field kept as sent** — `EditEvent.onSubmitClick` re-fetches `getAllRevisions(eventId)`
with the client's own value after a successful Create, so reassigning it would 404 that call.

*A client-computed hash cannot substitute for this.* You cannot make client-submitted data
tamper-evident against the client: the salt either lives only on the server (so the client cannot
compute it, and it is not part of the submission) or ships to the browser (where it is not secret,
because the attacker *is* the browser). A content hash authenticates content, not authority. A
hash would still be useful for two *different* jobs — ETag-style optimistic concurrency to catch
lost updates between concurrent editors, and git-style revision chaining for tamper evidence
against someone with direct database access — neither of which is implemented.

**Region winding: normalize on the frontend, reject on the backend.** Deliberately asymmetric.
`eventMapper.frontendToBackend` reverses a clockwise ring before submit (the pin-drag UI can
transiently produce one); the backend 422s it, because a bad winding arriving at the API means the
frontend was bypassed or has regressed and quietly repairing it would hide that. `OrderIndex` —
not list position — is the stored ring order (`backendToFrontend` sorts by it), so normalization
assigns `OrderIndex` *after* reversing and the backend check sorts by it before measuring.

Both tiers compute the **signed area** (solid angle) the ring covers on the unit sphere, by
fan-triangulating and summing Van Oosterom–Strackee per triangle. Positive is counterclockwise,
the orientation `EarClipping` requires. Three bands: counterclockwise accepts, clockwise 422s,
and `|area| <= 1e-12` 422s as *degenerate* — a collinear ring genuinely has no orientation, and
calling it clockwise would misinform the user. `tests/fixtures/regionWindingContract.json` holds
the cases and expected classifications and is read by **both** tiers, because the sign depends on
the handedness of the lat/long→XYZ mapping and a mismatch would invert every verdict.

*Honest accounting of why signed area over the older `regionWindingSign`:* it was **not** measured
to fix any case. The two agree on every ring constructed — spans from 0.5° to 240°, polar regions,
and rings densified with 1000 clustered points. What it buys is a meaningful magnitude (which is
what makes the degenerate band possible at all; `regionWindingSign` returns ~0 for a collinear
ring and would report it as clockwise), an explainable verdict, and no approximation of "outward"
to outgrow. `regionWindingSign` is kept only as the historical oracle in `region-winding.spec.ts`.

*Known limits, measured.* Orientation is not simplicity: a ring that is mostly counterclockwise
with a small self-crossing loop still totals positive and is accepted, while `EarClipping` throws
— contained because `DisplayRegion`/`EditableRegion` wrap the mesh in an `ErrorBoundary`, so it
fails to draw rather than taking the page down. A ring spanning more than 180° of longitude flips
sign (shortest arcs go the other way round and it encloses the complement) — correct, but
`EarClipping` accepts both orientations at that scale, so the two disagree there. Rings on a great
circle are sampling-dependent and are excluded from the contract fixture.

**Dates** are checked per field (month 1-12, day 1-31, hour 0-23, minute 0-59, earliest date not
after latest, compared as partial dates), on the event, plus the
"source can't predate its event" rule (see "Event Time"). Null means unspecified and is
allowed — partial dates are first-class. Equal bounds are allowed, since that is how the editor
records an exact date. Per-month validity (Feb 30) is **deliberately excluded**: it depends on the
calendar system, which the `JulianCalendar` item owns and both tiers are meant to share.

**Cross-tier constants** live in `npmfrontend/src/api/validationConstants.contract.test.js`, which
reads the real C# and JS sources and fails if a duplicated limit drifts — currently the image cap,
the PNG/JPEG signatures, and the region point cap. Latitude/longitude ranges are deliberately not
covered: they exist only on the backend, so there is no duplication to guard.

**No image is no image row (2026-11).** `Event.EventImage` is an *optional* reference navigation:
`Events.EventImageId` is nullable and `NULL` means the event has no image. The frontend sends no
`EventImage` at all for no image, and the backend returns `EventImage: null`. `Create` also still
accepts the older shape, a wrapper with empty bytes, and stores it as `NULL`. It used to be
`[Required]`, which caused two problems. `[ApiController]` model validation rejected a missing
wrapper with 400. Worse, EF made every `.Include(x => x.EventImage)` an **INNER JOIN**, so an event
stored without an image row disappeared from every read. "No image" therefore had to be stored as
an empty-bytes row. Migration `OptionalEventImage` made the column nullable, unlinked events from
those empty rows, and deleted the rows. The image→event FK changed from Cascade to no action, so
deleting an image row can never delete events (`Delete` removes the events itself). `Tags` stays
`[Required]`: it is a collection, which never causes INNER JOINs, so the only effect is that a
client sends `[]` for "none", never `null`. Plan: `claudePlans/9.OptionalEventImage.md`.

### Data Model (Entity Framework)

`Event` entity with eager-loaded related entities: Tags, EventImage, SpecificLocation (EventLocation), Region (array of EventLocation), Citations (each with its source as it is now), and typed-in Sources (with Authors).

The backend model has `Id` (database PK), `EventId` (shared across revisions), `Revision`, plus all the event fields. Time fields are flattened onto the entity (LB/UB Year/Month/Day/Hour/Min).

### Infrastructure

**Production (Azure):**
- **Frontend**: Two Azure Static Web Apps (Free tier) — `historyprojectswa` (`main` branch) and `historyprojectswa-testing` (`test` branch); each has its own URL; each workflow fetches its deployment token from Azure and replaces it after every deployment (claudePlans/16); CI/CD via manually maintained GitHub Actions workflows
- **Backend**: Two App Services on a single B1 plan — `historyprojectapi` (production, Always On) and `historyprojectapi-testing` (test branch); deployed via GitHub Actions using Azure OIDC (Workload Identity Federation — no secrets to rotate)
- **Database**: Two Azure SQL Basic databases on one logical SQL server — `HistoryProjectDb` (prod) and `HistoryProjectDb-Test` (test). Test auto-migrates on app startup (gated by `IsTesting()`); prod is migrated manually via `dotnet ef migrations script` to keep schema changes deliberate.
- **Auth**: Managed Identity per App Service → Azure SQL (no passwords or connection string secrets in config). Connection strings use `Authentication=Active Directory Managed Identity` to go straight to IMDS rather than probing the full DefaultAzureCredential chain.

**Local development:**
- Connection string read as `ConnectionStrings:LocalDb` in Development mode
- Windows: SQL Server Express, connection string in `appsettings.Development.json` (committed; Windows auth, no password)
- Linux: SQL Server 2022 Developer Edition in Docker, set up by `scripts/setup-linux-dev.sh`; connection string (with generated password) in .NET user-secrets, which override appsettings

**Both environments:**
- CORS enabled for frontend cross-origin requests
- Swagger UI available in development mode
- Backend targets **.NET 10** (migrated from .NET 8)

Detailed setup notes are archived in `claudePlans/2.GettingStartedSetup.txt`.

---

## Testing

Two frontend layers: **Vitest** unit tests (pure logic) and **Playwright** UI E2E.

**Unit (Vitest)** — `npm run test` from `npmfrontend/`. Tests live next to source as `src/**/*.test.{js,jsx}` (scoped via `vitest.config.js`; the `tests/` Playwright specs are excluded). Covers pure logic — currently the image helpers (`api/imageDataUrl.test.js`: magic-byte validation/sniffing incl. the disguised-file reject, size cap, data-URL round trip) and the event mapper contract (`api/eventMapper.test.js`: image bytes + `EventIsCreationOfSource` survive both directions). The image-validation tests load the real `tests/fixtures/images/` files so they run against genuine bytes.

**E2E (Playwright)**, TypeScript in `npmfrontend/tests/`. Run `npm run test:e2e` from `npmfrontend/`. Playwright boots the Vite dev server itself (`playwright.config.ts`, port 5173); no backend or DB required.

**Layer:** *UI* E2E — real browser, real React/Redux/Three.js — with the backend API stubbed at the network layer via `page.route`, served from `tests/fixtures/events.json`. Deterministic and Azure-independent, but does **not** verify the frontend↔backend contract (a true full-stack layer is a planned follow-up — see TODO.md "Full-stack testing").

**Scenarios covered** (reproduce/extend here):
- `smoke.spec.ts` (no mocking) — page loads with the expected `<title>`; the Three.js `<canvas>` is visible.
- `search.spec.ts` (mocks `GET **/api/HistoricalEvent/GetFirst100` in `beforeEach`) — search form visible on load; clicking Search renders result items; empty search still loads results without crashing; a result shows the fixture title; clicking a result populates the details panel.
- `image-upload.spec.ts` (mocks `GetFirst100`, and `POST Create` for the submit case) — a valid PNG/JPEG upload previews with no error; a real SVG and HTML-disguised-as-`.png` are rejected with an inline error; submitting a valid image posts non-empty `ImageBinary` (stripped base64) and preserves `EventIsCreationOfSource`. Extra `data-testid`s: `edit-event-button`, `image-upload-input`, `edit-image-preview`, `image-upload-error`, `submit-event-button`, `display-event-image`.
- `lazy-search-image.spec.ts` (mocks `GetFirst100`, `GetAllRevisions/**`, `GetImage/**`, `POST Create`) — searching downloads no images; selecting a result downloads only its image, once, rebuilt into a `data:image/png` URL; editing previews it and, left unchanged, submits `ExistingImageId` with no `EventImage`. The shared fixture `tests/fixtures/events.json` carries only the image Id, like the real backend; tests that show it serve `tests/fixtures/fixtureImage.ts`'s bytes from a mocked `GetImage`.
- `date-format.spec.ts` — months and days show two digits once the field is left, years don't change, an invalid value stays as typed, and the placeholders fit their boxes.
- `exact-date.spec.ts` (mocks `GetFirst100` per-test with tailored events; `POST Create` for the submit case) — event time opens in range mode when `begin != end` and exact mode when `begin == end`; display renders the exact date plainly (no "(exact)" suffix); checking "Exact date" and entering a year-only date posts `LB == UB` with null month/day (proves the begin==end proxy *and* that partial dates still submit). Extra `data-testid`s: `event-exact-date-checkbox`, `event-latest-subsection`.
- `cite-sources.spec.ts` (mocks through `fixtures/sources.ts`): searching, citing and opening a source; linking one that was typed in before; the duplicate ISBN notice. `drafts.spec.ts` covers entering a missing source and returning to the draft.
- `source-support.spec.ts`: "Supported by" down to an ISBN or link; the two lists of a source and their date rule; a refused circle moved to "Draws on"; "Supports" and "Used by".
- `revision-history.spec.ts` (mocks `GetFirst100` + `GetAllRevisions/**`) — selecting an event renders the revision history as a 2-column table: `Rev N — author` on the left and the UTC submittal time (`formatRevisionDate`, e.g. `2026-06-28 14:30 UTC`) on the right. `data-testid`s: `revision-row`, `revision-date`.
- `edit-submit-selection.spec.ts` (mocks `GetFirst100`, `GetAllRevisions`, and `POST Create`) — a successful submit shows the pending overlay (`submit-overlay`) while a delayed Create is in flight, then closes the panel and makes the event the active selection (details panel shows the new title, `display-event-image` visible, `search-result-item` highlighted); a failed Create (500) keeps the edit panel open with an inline `submit-error` (containing the backend reason), clears the overlay, and commits nothing (search list still 1 — no phantom). (New-event creation needs a globe click to place the pin; when written, it can now aim with `window.__globeTest.latLongClientXY` — see "3D canvas interactions" below. Until then: manual verification + the `selectEvent` unit test.)
- `globe-drag-camera-lock.spec.ts` (mocks `GetFirst100` + `GetAllRevisions/**` with its own event, see below) — in edit mode, dragging a pin or the region moves it while the camera stays still (`CameraDragLock`), including with focus elsewhere first; dragging empty globe still rotates, and keeps rotating after a pin drag (lock released); display-mode drags rotate (lock is edit-only); pressing the instant the cursor reaches/leaves the region grabs what's actually under it (press-time raycast, `cursorRaycast.js`); clicking an event on the globe selects it and clicking empty globe deselects.

- `optional-region.spec.ts` (mocks `GetFirst100`, `GetAllRevisions/**`, `POST Create`) — a new event starts as a single point with **Add region** (`add-region-button`); adding builds the 8-point ring, **Remove region** (`remove-region-button`) clears it; editing a stored event with no region adds nothing and leaves Submit disabled, and submits `Region: []`; adding a region to a point event submits the ring; removing a region submits `Region: []` with the location kept; removing a clockwise (invalid) region unblocks Submit.
- `edit-lat-long.spec.ts` (mocks `GetFirst100` + `GetAllRevisions/**`) — typing coordinates in the "Where" list moves the event pin and region points; invalid values are refused; Escape and clicking elsewhere discard; Enter without changes is not an edit.
- `globe-middle-mouse-pan.spec.ts` (mocks `GetFirst100` + `GetAllRevisions/**`) — middle-button drag pans (orbit target moves, camera-to-target distance unchanged) both sideways and up/down; the wheel still zooms; a middle-drag starting on a pin in edit mode pans and leaves the pin alone.

- `place-over-existing-events.spec.ts` (mocks the event list with its own event) — a new event can be placed on another event's region or pin; its pin can be dragged onto and off that region; the other event isn't highlighted while placing; outside placement, clicking a region or pin still selects its event.
- `globe-edit-cursors.spec.ts` (mocks `GetFirst100` + `GetAllRevisions/**` with its own event) — edit mode: hollow four-way arrows over the region and solid while pressed, `grab`/`grabbing` on a pin, default cursor on empty globe (also while rotating), and default again after leaving edit mode; display mode stays default. Cursor logic is a pure function (`GlobeSection/editCursors.js`, unit-tested) applied by `EditCursor.jsx` to the canvas.

**3D canvas interactions** (pattern from `globe-drag-camera-lock.spec.ts`):
- **Aiming:** non-production builds expose a read-only `window.__globeTest` (`GlobeSection/GlobeTestHook.jsx`; absent from production bundles): `cameraPosition()`, `cameraTarget()` (OrbitControls target: pan moves it, zoom doesn't), `pinClientXY(locationId)` (the id on the pin's `region-location-row`), and `latLongClientXY(lat, long)`. Don't aim at the region via its mesh bounding box: it uses a pre-sized vertex buffer, so the box doesn't match the visible shape.
- **Asserting:** "camera didn't move" = `cameraPosition()` unchanged; "pin/region moved" = its `region-location-row` text changed.
- **Driving a drag:** `page.mouse.move` to the target, `down`, hold past `MouseHandler`'s 200 ms drag threshold, `move` with `steps`, `up`.
- **Fixture spacing:** the shared fixture's primary pin sits almost on a boundary pin (41.9, 12.5 vs 42, 12), so a press can grab the wrong one. Interaction specs should use their own event with well-separated pins (that spec uses a 30–50°N, 0–25°E region with the primary outside it), wound counterclockwise.
- **Prove the test catches the bug:** temporarily disable the fix and confirm the test fails before relying on it.

**Fixture constraints** (a fixture that violates these silently breaks tests): backend **PascalCase** shape that `eventMapper.backendToFrontend` reads (`EventId`, `Title`, `SpecificLocation.Latitude`, `Region` as a flat array of `{Latitude, Longitude, OrderIndex}`); `SpecificLocation` non-null (selection dereferences it); region boundary wound **counterclockwise** (clockwise makes `EarClipping` throw). As of the region error boundary (2026-06) a clockwise region no longer blanks the whole UI — it is caught per-region and skipped — but valid fixtures should still be CCW so the region actually renders. `region-error-boundary.spec.ts` deliberately feeds a clockwise region (`fixtures/events-with-bad-region.json`) to assert the boundary contains the crash. UI selectors are `data-testid`: `search-input`, `search-button`, `search-result-item`, `details-event-title`.

**Visual checks** (`npmfrontend/visual/`, `npm run visual:*`; local and manual, not in CI). Playwright screenshots never include the mouse cursor (the OS draws it) and Playwright's mouse is synthetic, so the look of cursor- and drag-dependent UI couldn't be checked automatically. `visual/harness.mjs` (`openSession`):
- starts an invisible X screen (`Xvfb -noreset`; without `-noreset` the server resets, pointer back to center, whenever its last client disconnects), a Vite dev server (port 5199), and a **headed** Chromium on that screen, with the Wayland variables removed and `--ozone-platform=x11` (otherwise Chromium opens on the developer's real Wayland desktop);
- `mouse.moveTo/down/up` move and press the **real** X pointer through XTest (`visual/xinput.py`, ctypes, no extra packages), and each move is verified against the page's own `mousemove` coordinates;
- `capture.screen/aroundPointer/strip` grab the screen with `ffmpeg -f x11grab -draw_mouse 1`, so the OS cursor (Yaru theme) is in the image.

Aiming uses `window.__globeTest`, so it runs against the dev server, not deployed builds. Scenario `edit-cursors.mjs` (`visual:cursors`) asserts the page's cursor at each step and saves a strip: hollow arrows / solid arrows over the region, open / closed hand on a pin, normal arrow on empty globe. It reproduced exactly what the user saw when confirming the cursors (2026-11-25). Scenario `optional-region.mjs` (`visual:region`) removes then re-adds an event's region in edit mode and saves a strip (with region / removed / added); it asserts the spot where the removed polygon was no longer shows the region cursor. Scenario `overhaul.mjs` (`visual:overhaul`) loads 10 color-coded events and saves the whole screen three times (automatic blur; `?blur=on` with the cursor on the details panel; the same event in edit mode); it asserts the canvas fills the screen, the three panels exist, the timeline stacks into 3 rows and the selected event is ringed. After a page navigation, call `mouse.recalibrate()`.

**CI:** `.github/workflows/playwright.yml`, job `frontend-tests` (lint, Vitest, Playwright). Runs on every PR into `main`/`test` (no path filter, because it's a required check) and on pushes that touch `npmfrontend/**`.

### Backend tests (two layers)

The frontend suites above mock the API, so they deliberately don't verify the frontend↔backend contract. Two backend layers cover that gap.

**Layer 1 — per-push deterministic** (`WebAPI/UnitTesting`, MSTest). No Azure/SQL: controller tests run over EF Core **InMemory**. `CreateImageValidationTests` asserts `Create` returns 200 for a valid PNG/JPEG/no-image and 422 for oversized / non-image (disguised) bytes. `ReadEndpointContractTests` asserts `GetFirst100` returns latest-only per `EventId` and eager-loads the related entities (queried via a fresh context so a missing `.Include` would surface), with `EventImage` as an Id-only stub (no bytes). `JsonContractTests` reproduces the `Program.cs` Newtonsoft settings (`ReferenceLoopHandling.Ignore` + `DefaultContractResolver`) and asserts the PascalCase key/shape contract `backendToFrontend` reads — the casing-drift guard. Run: `dotnet test WebAPI/UnitTesting/UnitTesting.csproj`. CI: `.github/workflows/dotnet-tests.yml` (push/PR to `main`/`test`, paths `WebAPI/**`).

**Layer 2 — nightly/manual live-DB** (`WebAPI/LiveE2ETests`, MSTest + `HttpClient` against the deployed test App Service). Verifies the real live JSON contract and genuine long-term persistence/edits. **Data lifecycle — namespaced, capped, never wipe:** all test data lives under a reserved `__e2e__` tag; a small set of **permanent** `Test Event N E2E` events (fixed `EventId`s) is seeded idempotently (create-if-absent), read/contract tests run against them, and edit tests **append a new revision** (history grows, event count stays capped). `ClassInitialize` sweeps **orphans** (any `__e2e__`-tagged event not in the permanent set) — cleanup is namespace-scoped only, so the tests never wipe the DB or touch real data. To empty the test DB by hand, run `scripts/clear-test-database.sql` in the Azure portal's Query editor; it refuses to run on any other database, and the next nightly run recreates the permanent events. Gated on the `E2E_API_BASE_URL` env var (repo variable; e.g. the test App Service URL); when unset the tests **skip** (`Assert.Inconclusive`), so they're no-ops per-push and locally. CI: `.github/workflows/live-e2e.yml` (nightly cron + `workflow_dispatch`; warms the App Service first for cold-start tolerance).

---

## Design Decisions Log

### Accounts: Login That Lasts, and 2FA (2026-12)
Reading is public; creating and editing needs a login. Only the owner has an account and there is no sign-up. Decisions, reasons and the steps for creating the account are in `claudePlans/15.AccountSystem.md`. In short:
- **ASP.NET Core Identity in the existing database** (`WebAPI/Accounts/`, `AccountController`), with bearer tokens: one hour of access, renewed by a refresh token that lasts 10 days from its last use. So 10 days *without a visit* end a login. The keys that protect the tokens are in the database, so a deployment signs nobody out.
- **Policies:** `CanEdit` (2FA is on) for Create and Update, `CanDelete` for Delete. Two exceptions, neither possible in production: the Development account, and the live tests' account on the test site.
- **Ending logins:** changing the password, turning 2FA on or off, and "Sign out other devices" change the account's security stamp. Every request with a login is checked against it (`CurrentLogins`), so the other logins end at once.
- **Encryption:** authenticator keys and recovery codes are encrypted in the database by ASP.NET Data Protection (`LoginSecrets`), each value tied to its account and field. Data Protection's own keys, which also protect the login tokens, are in the `DataProtectionKeys` table, locked by an Azure Key Vault key that never leaves the vault (`Account:KeyVaultKey` setting, managed identity). Both kinds of key rotate every 90 days, and everything encrypted names the key and version it needs, so nothing older breaks. **Never delete rows from `DataProtectionKeys` or old versions of the vault key.** If the setting is added later, `SecretUpgrade` encrypts what is there at startup, before anything reads a login key. Without the setting nothing is encrypted: normal in Development, a warning in the admin's account menu elsewhere, and production refuses to create an account. Setup and reasons: `claudePlans/16.RotatingCredentials.md`.
- **Lockout:** five wrong passwords or codes lock the account for five minutes, wherever they were entered. A try is counted before it is checked (`LoginAttempts`), so tries sent at the same moment are all counted. Login requests are also limited to 30 per minute and address (`RequestLimits`).
- **Changing how an account signs in** needs the login again: the password for a new password, and the password plus a code for moving 2FA or making new recovery codes. The first recovery codes after turning on 2FA are the exception.
- **Frontend:** `src/Account/` has the toolbar and the windows; `api/loginTokens.js` stores and renews the tokens. If a login ends during an edit, the sign-in window opens over the editor and the edit is kept.
- **Known limit:** a script running on the page could steal the tokens. See "Safer logins" in TODO.md.

### Event Delete: Whole-Event Hard Delete, Gated to Non-Prod (2026-07)
`Delete/{eventId}` hard-deletes the **entire** event — every revision of the `EventId` plus its owned children (Region locations, specific location, image, sources, source authors) — via load-graph + `RemoveRange` (no schema/cascade migration). It previously loaded one row without includes and `Remove`d it, which both (a) **500'd** on the real DB (Region/Source rows carry `NO ACTION` FKs to the Event, so removing the Event alone violates them) and (b) only removed a **single revision**. There is **no user-facing delete** — the app is append-only (editing always appends a revision) — so this endpoint is backend-only test/admin cleanup; the live-E2E orphan cleanup is its only caller. It needs an admin login with 2FA (or the test site's live-test account), and is also **gated to dev/test** (`IsDevelopment() || IsTesting()`); prod returns 403. Tags are shared via the `EventTag` many-to-many join, so their join rows drop by DB cascade but the `Tag` entities are left for other events. Soft-delete was considered and rejected: the append-only UI already guarantees history persistence, and soft-delete wouldn't free the test-DB rows this endpoint exists to clean.

### Event Image Persistence (2026-06)
Event images persist as **raw bytes** in `EventImage.ImageBinary` (`varbinary(max)`); no re-encoding and no stored MIME type. The frontend captures an upload as a base64 data URL; `eventMapper.frontendToBackend` strips the `data:...;base64,` prefix and sends the bare base64 body, which Newtonsoft deserializes to `byte[]`. On read, `backendToFrontend` rebuilds the data URL and derives the MIME by **sniffing the leading magic bytes** (PNG `89 50 4E 47`, JPEG `FF D8 FF`) rather than carrying a label. Uploads are validated by **magic-byte signature + a 5 MB size cap** on the client (`api/imageDataUrl.js`) *and* re-validated server-side in `HistoricalEventController.Create` (→ 422) — validation, not the MIME label, is what prevents arbitrary bytes from being stored; the `MAX_IMAGE_BYTES` constant is mirrored in both. Images are rendered via `<img src={dataUrl}>`, which runs untrusted SVG without executing script — but SVG is rejected at upload anyway (only PNG/JPEG pass). Search results don't carry image bytes; the selected event's image is fetched on demand (see "Snapshots Share Unchanged Images (2026-11)" and claudePlans/12). Unchanged images are shared across revisions (see "Snapshots Share Unchanged Images (2026-11)"). The `Event.EventIsCreationOfSource` flag (already wired through the frontend) is now a persisted backend column as part of the same work.

### Confirm-Before-Commit Submit (2026-06)
`EditEvent.onSubmitClick` awaits the backend `createEvent` **before** mutating local state. While the request is in flight the edit panel stays open under a semi-transparent scrim with an orbiting comet ("Submitting...", Tailwind `animate-spin` on a glowing dot — no library/CSS-config change) and the buttons are disabled. On **failure** it drops the scrim, stays in edit mode, and shows the backend's reason inline (`createEvent` now includes the response body in its thrown error, so a 422 like "Image exceeds 5MB limit." is shown) so the user can fix and retry. This replaces the earlier *optimistic* flow (append/select/exit first, then fire-and-`console.error`), which left a **phantom** event/revision in `allEvents` on any rejection (422/500/network) until reload — newly reachable once server-side image validation could 422.

On **success** it does an authoritative confirm-and-refresh rather than trusting the locally-built event: it re-fetches `GetAllRevisions(eventId)`, updates **only that event** in place in `allEvents` (`upsertEventRevisions` — drop the old entries for that `eventId`, append the fresh set; other events untouched), seeds RevisionStack's query cache from the same fetch (`queryClient.setQueryData(["revisions", eventId], fresh)`) so the revision-history list is correct the instant the panel opens (no separate invalidate-driven refetch lag), selects the latest fresh revision, then exits edit mode. The scrim stays up across both round-trips (Create, then the re-fetch). If the re-fetch fails after a *successful* Create, it falls back to the optimistic append + `invalidateQueries` so the submit isn't lost. Clicking a revision in RevisionStack loads that revision into the display panel and moves the highlight (via `selectEvent`; current row keyed on `selectedEventReducer.revision`).

### Submit Selects the Event; Shared `selectEvent` Helper (2026-06)
On a successful submit, `EditEvent.onSubmitClick` makes the just-submitted event the active selection (`AppState/selectEvent.js`: `setSelectedEvent` + `selectedEventStateActions.load` with lat/long→sphere-point conversion). Previously selection was left to a re-sync `useEffect` in `SearchSectionMain` that only re-points an *already-selected* event — so a brand-new event (never `setSelectedEvent`'d, placed via the globe) was appended to `allEvents` but never selected, leaving the details panel blank/stale. (Originally this ran independent of the network as part of an optimistic append; it now runs in the success branch of the confirm-before-commit flow above.) The convert+select block was duplicated in three places (`SearchSectionMain.onEventClicked`, its re-sync effect, `RevisionStack.onRevisionClick`); all now route through the shared `selectEvent` helper so they can't drift.

### Exact Date via begin==end Proxy (2026-06)
The "Exact date" mode stores a single point in time as `earliest == latest` rather than adding a boolean column. This is unambiguous — a range whose bounds are equal *is* a single point — and lossless: such an event reloads into exact-mode UI, and unchecking the box reveals both (equal) bounds to widen. The editors keep the bounds equal by mirroring earliest→latest in Redux on every keystroke while exact mode is on, so the existing mapper/backend persist `LB == UB` with no changes (no migration). Equal bounds display as a single plain date (an earlier "(exact)" suffix was dropped per user preference — the date is shown as provided). Considered and rejected: a dedicated boolean column (extra schema + migration for information already derivable from the bounds).

### "POI" to "Event" Rename (2026-02)
The domain term "event" replaced the UI term "POI" (Point of Interest) throughout the codebase. Users think about historical events, not abstract points of interest. All state slices, components, and variables were renamed.

### Separate Edit and Display Components (2026-02)
Rather than toggling visibility/editability within single components, the project uses dedicated `Edit*` and `Display*` component trees. This keeps each component simple and avoids conditional complexity. The naming convention:
- `Display*` — read-only, fed by `selectedEventReducer`
- `Edit*` — editable, fed by `editEventReducer`

### Link Lines Between Loaded Events (2027-01)
Lines join loaded events that share a tag (in time order), support each other, or draw on each other (`claudePlans/19.LinkLines.md`). The frontend works them out from data the events already carry, in `AppState/eventLinks.js`; `selectLinkView` in `stateSliceLinks` is the one place that says which lines exist and which are lit, so the timeline and the globe can't disagree. A selected line wins over the selected event, and stays lit while the user steps between events on it. A tag on more than half of the loaded events, and `source`, get a line only when selected: they join nearly everything.

The details panel marks what belongs to a selected line, in its color: the tag, or the cards under "Supported by", "Draws on", "Supports" and "Used by". It marks only sources that are loaded, because only those have a line, and nothing while just an event is selected.

The timeline folds long stretches (`buildTimeScale`): evenly spaced years squeeze a whole life into a few pixels once a modern book is loaded. Its year labels are therefore not evenly spaced, and folded gaps are marked `//`.

### Full Snapshot Revisions (2026-03)
Each edit creates a complete new event object rather than storing diffs. This is simple to implement, easy to reason about, and sufficient for the current scale. The backend can use SQL Server temporal tables later for more efficient storage.

### Snapshots Share Unchanged Images (2026-11)
Revisions are still logical full snapshots, but an **unchanged image is shared** with earlier revisions of the same event instead of stored again (the git model: snapshots that share unchanged objects). Diffs were considered and rejected: rebuilding "latest" would mean replaying a chain, search would need a separate current copy, and the text fields are a few KB anyway; the image is what costs megabytes. The schema already allowed it (`Event → EventImage` is many-to-one), so no table change was needed. Plan and measurements: `claudePlans/8.ImageSharingAndSlimPayloads.md`.
- **Fingerprint:** `EventImage.ImageMD5Hash` is plain MD5 of the bytes (duplicate detection, not security), computed server-side only. It used to be a randomly keyed `HMACMD5`, so identical images never matched; migration `FixImageMD5Hash` recomputed stored values with `HASHBYTES('MD5', ...)`.
- **Write (`Create`):** reuse when the client sends `ExistingImageId` (a `[NotMapped]` request field; the frontend sends it when the image wasn't changed in the editor, with no bytes), or when the sent bytes hash-match an earlier revision's image. Reuse is limited to the **same `EventId`**: a client can't attach another event's image, and `Delete` stays safe (deleting a chain deletes its image rows, and an image still referenced by another event would fail that delete on the FK; cross-event sharing would need reference counting). Unknown/foreign `ExistingImageId` → 422. New image rows get a server-chosen Id. When reusing a row, `Create` clears the image navigation *before* `Add` and sets the `EventImageId` FK directly (this was required while the navigation was `[Required]`: nulling it on a tracked new entity made EF drop the revision as an orphan).
- **Read (`GetAllRevisions`, and `GetFirst100` since 2026-12):** no image bytes at all; each revision has `EventImage { Id, ImageBinary: "" }`, or `EventImage: null` if it has no image. Images come from **`GetImage/{imageId}`** (raw bytes, `Cache-Control: public, max-age=31536000, immutable`, since image rows are never modified; 204 if the row holds no image). The frontend fetches by Id only when an image is shown (`api/useEventImageDataUrl.js`, React Query key `["eventImage", id]`, never stale), so revisions sharing an image download it once. `Create` returns the saved `EventImageId` (null for no image), and the editor caches a just-uploaded image under it so the new revision doesn't download it straight back. Search (`GetFirst100`) used to carry each result's image inline (up to 100 images on the first search, plus a data URL per event held in `allEvents`); since claudePlans/12 it sends the same `{ Id }` stubs, built by the shared `AttachImageIdStubs` helper, and an image is downloaded when its event is selected. `GetLatestRevision`/`GetSpecificRevision` still include bytes.
- **Related:** all multi-`Include` reads use **split queries** (`Program.cs`), so collections no longer repeat the event row (and joined image bytes) per combination; queries with `Take`/`Skip` need an `OrderBy` for that. `Create` returns only `CreatedRevision { Id, EventId, Revision, RevisionDateTime, EventImageId }`, not the saved event. `RevisionStack` doesn't refetch on window focus (`staleTime` 60 s).
- **Result (local, 4.5 MB image, 5 text-only edits):** submit 6 MB up + 6 MB down → ~1 KB; revision history 30.7 MB / 9.4 s → 8 KB / 10 ms, plus one 4.6 MB image download (raw, cacheable) when shown; stored 22.5 MB → 4.5 MB.

### Display Pins as Props-Driven Components (2026-02)
Display pins and regions receive all data via props, with no Redux connection. This makes them lightweight and allows rendering many of them (one per search result) without performance concerns from Redux subscriptions.

### Azure Hosting Architecture (2026-04)
Frontend on two Azure Static Web Apps (Free) — one per branch (`main`/`test`), each with its own URL and SWA API token. Backend on two App Services sharing one B1 plan (production + test), originally with a single Azure SQL Basic database shared between environments (split into separate prod/test DBs in 2026-05 — see "Test Database Split (2026-05)" below). Managed Identity handles DB auth — no stored credentials. CI/CD via GitHub Actions: frontend workflows are manually maintained (split per SWA), backend workflow uses Azure OIDC (Workload Identity Federation) so basic auth stays disabled and no secrets need rotation. Two separate App Services chosen over deployment slots because slots require Standard tier (~$70/mo).

### Test Database Split (2026-05)
Test and prod environments now have separate Azure SQL Basic databases (`HistoryProjectDb` and `HistoryProjectDb-Test`) on the same logical SQL server. Previously the test App Service shared the prod DB, which meant any Create/Update operation from test would write into prod data.

Auto-migration is gated to `Development` and `Testing` environments only via the `IsTesting()` extension in `HostEnvironmentExtensions.cs`; prod schema changes are run manually via `dotnet ef migrations script` against the live DB to keep them deliberate. The test App Service runs with `ASPNETCORE_ENVIRONMENT=Testing` and `AzureSql:Database=HistoryProjectDb-Test`.

### Cold-start Reliability (2026-05)
Two changes guard against cold-start behavior on the B1 App Service plan:

1. `EnableRetryOnFailure(maxRetryCount: 6, maxRetryDelay: 30s)` on the `DbContext` (Program.cs). The first SQL login after a container cold start frequently fails with a transient `TdsParser` "Connection reset by peer" — common during the MI auth handshake. EF Core's retry strategy retries transparently with exponential backoff, masking the failure from the user.

2. `DbWarmupService` — an `IHostedService` registered in `Program.cs` that opens a `SELECT 1` during `StartAsync`. Because `IHostedService.StartAsync` runs before Kestrel begins accepting requests, the MI token fetch + TLS + TDS handshake costs are paid during boot rather than on the first user request. Warmup failures are swallowed and logged as warnings — the first user request will still benefit from `EnableRetryOnFailure`.

Together: the first request after a deploy or container recycle should succeed instead of erroring. The B1 cold-boot stall itself (cert rehash, container respawn) is unchanged — that's a plan-tier property and outside the scope of these app-level mitigations.

### SQL Authentication via Active Directory Managed Identity (2026-05)
The connection string switched from `Authentication=Active Directory Default` to `Authentication=Active Directory Managed Identity`. The "Default" credential chain probes multiple sources (env vars, Azure CLI, MI, etc.) and was producing intermittent token-acquisition failures on App Service; "Managed Identity" goes straight to IMDS and is more reliable.

### New Event Creation Workflow (2026-05)
Brand-new events are created via a three-stage workflow when nothing is selected:

1. **Idle.** `DetailsMain.jsx` shows "No event selected" plus "Create New Event" and "Create Source" buttons.
2. **Awaiting placement.** Clicking the button dispatches `prepareNewEvent`, which sets a `newEventAwaitingPlacement` flag in `stateSliceEditEvent`. The details panel swaps to a disabled "Click on globe" button and a Cancel button. Edit mode is NOT yet on. The cursor goes through existing events' pins and regions to the globe, so an event can be placed on top of another (2026-12). Search-result clicks are ignored in this state — explicit Cancel (`endEditMode`, which resets to `initialState`) is the only exit.
3. **Globe click → edit mode.** `MouseHandler.jsx` detects `newEventAwaitingPlacement && clickedGlobe` and dispatches a single combined action `startNewEvent(spherePoint)` that atomically sets `editModeOn: true`, generates a fresh `eventId` via `uuid()`, sets `primaryLoc`, clears the awaiting flag, and stores an empty `originalEvent` snapshot. The empty snapshot is required because `EditEvent.hasChanges` returns false when `originalEvent` is null, which would leave Submit permanently disabled for a new event. The new event starts as a single point; the default 8-pin ring is only created when the user clicks **Add region** (2026-12, see "Location Required, Region Optional").

Two existing patterns extended at the same time: empty-globe-click (no display mesh, not editing, not awaiting) now deselects the current event by dispatching `setSelectedEvent(null)` + `selectedEventStateActions.clear()` (mirroring the search-result re-click pattern in `SearchSectionMain.jsx`). `EditEvent.onSubmitClick` was hardened to optional-chain `allEvents.forEach` because `allEvents` is null until the user has run Search at least once.

Also during this work: `EventSource.Where` was flipped from `[Required, MaxLength(128)]` to nullable `string?` because the frontend has no UI for it and the data-model comment in `stateSliceEditEvent.jsx` documents it as optional ("Chapter 3, paragraph 28"). EF migration `MakeEventSourceWhereNullable` (2026-05-23) makes the column nullable. Test auto-migrates on app startup; prod will need a manual `dotnet ef migrations script` run before its next deploy.

### Location Required, Region Optional (2026-12)
Every event has a primary location; a region is added only when the place is uncertain or covers an area. A precise point event has no boundary at all. (Plan: `claudePlans/11.LocationRequiredRegionOptional.md`.)

- **Backend.** `EventValidation` returns 422 "Missing required value: 'Primary location'" when `SpecificLocation` is null. A region no longer substitutes for it. A region with 1–2 points is also a 422: it encloses nothing and no viewer draws it. Empty or null `Region` is fine. Rejected requests save nothing (validation runs before any database work).
- **No database constraint, on purpose.** `SpecificLocationId` stays nullable. Marking the navigation `[Required]` would make every `.Include(x => x.SpecificLocation)` an INNER JOIN, so any row that ever lacked a location would vanish from every read endpoint (the `EventImage` trap, claudePlans/9). No migration, so nothing to run on prod.
- **Editor.** `EditableRegion` no longer creates the default ring when the boundary list is empty. That used to run on new events *and* on editing a stored event with no region, which silently added an 8-point ring and enabled Submit with no real change. The Where panel (`EditEventRegion`) now has **Add region** (no region: builds the default ring around the pin via `regionDefault.js`) and **Remove region** (next to Subdivide: clears the ring and any selection on its pins). Removing an invalid (red) region unblocks Submit, because `EditRegionMesh` publishes `regionValid = true` for < 3 points; it also empties its buffers (draw range 0, so the raycaster can't grab a leftover shape) and the wireframe.
- **Removed-region ghost (2026-12-16).** While editing, `DisplayRegion` draws the event's *saved* shape as a blue ghost behind the edit. After **Remove region** the ghost stays until submit (the saved event still has a region), which read as "the region didn't go away". So when the edit has no boundary points, the ghost fill and its boundary pins turn dull red (`displayPinMeshInfo.removedRegionColor`); Add region turns it blue again. Test hook `__globeTest.displayRegionColor(eventId)` lets Playwright check it.
- **Mapper.** `frontendToBackend` sends `Region: []` for fewer than 3 points.
- **Display** already handled a pin with no polygon (`DisplayRegion` only builds the mesh for 3+ points).
- **Tests.** `CreatePayloadValidationTests` (no location, region without location, location with null/empty region), `RegionWindingValidationTests` (1–2 points → 422), `optional-region.spec.ts`, and the visual check `visual:region`.

### .NET 10 Migration (2026-04)
The backend was retargeted from .NET 8 to .NET 10. The development machine only has the .NET 10 SDK installed, making .NET 8 non-functional locally. No API or EF Core changes were required — the migration was a `<TargetFramework>` change in the project file only.

### Display Region Interaction (2026-04)
Display regions (`DisplayRegion`) support hover detection and click-to-select via the Three.js raycaster. Only the topmost intersected mesh is acted on — other event regions may be behind the cursor in the ray path. While placing a new event and in edit mode, display pins and regions are left out of the raycast altogether (`clickableMeshes` in `Scene.jsx`), so the cursor reaches the globe or the event being edited behind them. In edit mode they are dimmed gray; the event being edited shows its display region as a blue ghost for spatial reference. Clicking an already-selected event deselects it. These behaviors are centralized in `MouseHandler.jsx` using `mesh.userData.eventId` for event identification.

### Region Winding Validation & Last-Valid Edit Mesh (2026-06)
`EarClipping` requires the boundary wound counterclockwise as seen from outside the globe; a clockwise (or otherwise untriangulatable) boundary throws. Rather than let the edit mesh disappear (the error-boundary fallback) when a user twists pins into an invalid shape, the editor now keeps the **last valid** mesh on screen and recolors it **red** until the boundary is valid again, then restores **blue**. Mechanism: `regionWindingSign` / `isRegionWindingValid` (`regionMeshGeometry.js`) — an origin-relative spherical "vector-area" test (sum of edge cross products dotted with the outward radial) that matches `EarClipping#isEar`'s convention. In `EditRegionMesh`'s regen `useLayoutEffect`, validity = winding-CCW **and** `generateRegionMesh` succeeds (wrapped in try/catch as a backstop). On invalid, the pre-allocated buffers (see buffer entry below) are simply **not** overwritten — so the last valid geometry stays on the GPU for free — and the material flips to `editRegionMeshInfo.errorColor`; on valid, buffers are rebuilt and the color returns to `validColor`. Because the throw is now handled locally, the edit-path error boundary stops tripping for ordinary bad windings (it stays as a last-resort net). Color updates on pin **release** (boundary commit); live mid-drag recoloring waits on the deferred single-pin live-tracking refactor. Oracle test `region-winding.spec.ts` locks the classifier's sign to EarClipping's actual accept/reject. **Submit gating (2026-06 follow-up):** the gate no longer recomputes winding in `EditEvent`. `EditRegionMesh` already triangulates to build the mesh and knows valid-vs-red, so it **publishes** that result to a `regionValid` flag in `stateSliceEditEvent` (a small `setRegionValid` reducer; dispatched ref-guarded, only on a true↔false transition) and `EditEvent.hasRegionError` simply reads it. This (a) avoids triangulating twice — important ahead of the planned per-frame single-pin regen — and (b) closes a real gap: the winding classifier sums the sign over the **whole** boundary, so a *local* single-pin twist can keep global winding positive (classifier passes) while EarClipping still throws "Iterated all points twice"; the old winding-only gate left Submit enabled for that case, persisting a region whose display mesh can't render. `regionValid` defaults `true` and resets on every edit-mode enter/leave (all entry actions spread `...initialState`). The oracle test adds a "local twist" fixture (winding-valid yet throws) to lock that triangulation-success — not winding — is the correct signal. **Still not covered (out of scope by decision):** true edge-crossing self-intersection that triangulates *silently wrong* without throwing (no crash, CCW, gate passes); catching those would need a separate O(n²) segment test, deliberately deferred — "just catch the crashes."

**Gating correctness fixes (2026-07):** Three related gate bugs (2026-06 code review) were closed, all in `EditRegionMesh.writeRegionMesh`. (1) The winding **pre-gate** was removed — triangulation success, now inseparable from the buffer-capacity check, is the *sole* validity signal, matching read-only `DisplayRegionMesh`. `regionWindingSign` sums **un-normalized** vertex vectors for its centroid, so over a large/pole-spanning extent the sign can flip even for a boundary `EarClipping` accepts (concrete: a 40°S–40°N × 120°W–120°E CCW square signs `−693` yet triangulates fine), which previously *falsely* red-flagged and blocked Submit on a valid region. `regionWindingSign` / `isRegionWindingValid` stay exported as the oracle-test classifier and reserved for the planned backend winding-normalize. (2) Buffer **over-capacity** is folded into the validity decision — a small `buildRegionBuffers` helper returns null on *either* a triangulation throw *or* an over-budget result — so an over-capacity region blocks Submit, instead of the old order that published `regionValid=true` and the valid color *before* the capacity check returned (enabling Submit over a stale/blank fill). (3) **Reversed-fill red:** on any invalid boundary the editor retries the *reversed* point order — a merely-clockwise region reverses to CCW and renders its true shape in **red** rather than showing nothing on first-load of already-invalid stored data (no last-valid buffer exists yet); a genuinely self-intersecting boundary fails reversed too and falls back to last-valid / pins-only. Regressions: `region-edit-gating.spec.ts` (large-valid region **enables** Submit — verified to fail against the pre-fix code; clockwise stays disabled) plus an extended `region-winding.spec.ts` oracle pinning that the large region signs `<0` yet triangulates.

### Region Rendering Error Boundary (2026-06)
A region whose boundary triangulates badly — most commonly **clockwise** winding — makes `EarClipping` throw `"Iterated all points twice with no triangles"` (`regionMeshGeometry.js`). The throw originates inside the react-three-fiber tree (`DisplayRegionMesh` `useEffect`, `EditRegionMesh` `useLayoutEffect`); with no boundary it unwound to the React root and blanked the **entire** UI, including the search list. A small custom `ErrorBoundary` class (`GlobeSection/Region/ErrorBoundary.jsx`, no new dependency) now wraps each region fill mesh **per region**: `DisplayRegion` wraps its `DisplayRegionMesh` (pins stay as siblings), and `EditableRegion` wraps the edit region mesh. The boundary must sit **inside `<Canvas>`** — a boundary in the outer DOM tree does not catch r3f-tree errors. `fallback` is `null` (the bad region simply renders nothing); `onError` logs the offending `eventId`; `resetKeys=[regionBoundaries]` lets a tripped boundary recover when the boundary data changes (so a bad mid-edit shape recovers once the user fixes it). This is the safety net; winding validation at edit time is the planned root-cause prevention. Note all `generateRegionMesh` calls are in effects (catchable); the live-drag `useFrame` does not triangulate, so its errors (none expected) would not be caught here.

### Region Mesh Pre-Allocated Dynamic Buffers (2026-06)
`EditRegionMesh` no longer allocates fresh `THREE.Float32BufferAttribute` / `Uint32BufferAttribute` on every mesh update. It allocates one large position buffer (`MAX_VERTICES = 4096` × 3 floats) and one index buffer (`MAX_INDICES = 4096 × 8`) once via `initGeometryBuffers()`, both `DynamicDrawUsage`, attached to the geometry a single time. Each update copies `generateRegionMesh` output in with `TypedArray.set(...)` and renders only the live slice via `geometry.setDrawRange(0, indexCount)`; `activeVertexCount` tracks the live length so the whole-region drag `useFrame` snapshots/rotates only active vertices, not the zeroed tail. A capacity guard `console.warn`s and skips the update if a region exceeds the buffers (strictly safer than overflowing), and as of the 2026-07 gating fix also marks the region invalid so Submit is blocked (see winding section). Sizing is comfortable: a default 8-pin region subdivides to a few dozen vertices and even a near-hemisphere region stays under ~700, so the guard realistically never fires. Bounding sphere is intentionally conservative (computed over the full buffer incl. the zeroed tail at globe center) — only ever makes frustum culling less aggressive, never culls a visible mesh. This removes the per-update GPU-buffer churn and is the foundation for live single-pin polygon tracking (Refactor Step 3), which re-runs `generateRegionMesh` per frame.

### Reactive UI Principle — No JSX in State, No Imperative DOM (2026-04)
Established during the SearchSectionMain refactor. The rule: components read from Redux and render — no JSX elements stored in `useState`, no `document.getElementById` to set styles imperatively, no refs used to paper over stale closures.

Storing JSX in state freezes closures at creation time, causing stale reads of Redux values (the original `allEventsRef` workaround was a symptom). The fix: store only data (IDs, queries) in state and derive JSX during each render cycle. Selection highlighting is expressed as `eventId === selectedEvent?.eventId` inline, not via imperative className assignment.

This principle applies project-wide. `EditEventRegion` was also corrected during the same refactor.

---

### Glass Panels Over a Full-Window Globe (2026-12)
The UI was restyled from a fixed 10-column grid with bright outlines to translucent panels floating over a full-window globe (claudePlans/13, user-approved mock-up). The cost was measured before building it: on a software rasterizer the full-window canvas cost about a third of the frame rate and the blur about 40% more. The answers were render-on-demand (idle costs nothing) and turning the blur off, plus reducing resolution, on software renderers only. Search became "random 10" with per-event colors shared by a new timeline, as a stand-in until real search and "event of the day".

## Validation Rules

One list of rules decides everything (2026-12, claudePlans/14): `Edit/editValidation.js`. `validateEdit` is a pure function from edit state to a list of problems; components read it through the memoized `selectEditProblems`. The red fields, source cards and sections **and** the Submit button all use that list, so they can't disagree (before, each component had its own checks and Submit a shorter list, so a blank year was shown as an error yet submitted as -99999). Add a rule there, never in a component.

**Submit requires:**
- Title, summary, at least one tag, a primary location
- A source event: a source title and kind, and for a modern work a valid ISBN or "No ISBN available" checked; and a place to check it where its kind needs one (checked by the backend too)
- At least one source, except on a source event (user decisions 2026-12-20 and 2026-12-31; checked by the backend too)
- Dates: integer year for both bounds; month 1-12 and day 1-31 if given; latest not before earliest
- Each source: a latest date not before the event's earliest date (claudePlans/10); a source the event draws on: not written after it. No supporting source that the event itself supports
- A region that can be triangulated, if there is one (`regionValid`, published by `EditRegionMesh`)

**Display:** red spreads outward from the field (`.field-invalid`, `aria-invalid`) to its source card (`.card-invalid`) to its section (`.edit-section-invalid`). A line above Submit counts the problems. In "Exact date" mode a problem counts once though both bounds hold it.

The editor's inputs are controlled from Redux: no component keeps its own copy of a value or an error. Undo/redo will rely on this.

---

## Styling Conventions

- **Tailwind CSS** for all styling. Tokens live in `tailwind.config.js` (`ink`, `ink-soft/muted/faint`, `accent` #6cb8ff, `accent-ink`, `danger`, `pin`); shared classes in `index.css`: `.glass`, `.field` / `.field-invalid`, `.btn-primary` / `.btn-secondary` / `.btn-quiet` / `.btn-danger` / `.btn-icon`, `.section-label` (uppercase panel label), `.section-heading` (When, Where, Sources...), `.chip` (tags), `.card` (one source), `.row-item` / `.row-item-selected`, and for the editor `.edit-section` / `.edit-section-invalid`, `.field-error`, `.field-hint`. Change the look there, not per component.
- **Fonts:** Inter (text) and Space Grotesk (`font-display`, headings), bundled via `@fontsource` (no request to Google).
- **Color means something:** one accent for primary actions and selection, red only for errors, the 10 `EVENT_COLORS` only for telling loaded events apart. No decorative outlines: group with spacing and headings.
- **Details panel layout:** Display and Edit both have a body that scrolls between a fixed top (title / "Editing · new revision" label) and a fixed footer bar (author plus Edit, or Cancel and Submit), so the main actions never scroll away. Pin and region rows show a dot in the globe's pin color (red pin, amber region corner).
- Dark theme throughout (the globe dictates a dark background)
