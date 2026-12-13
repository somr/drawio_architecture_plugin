# Changelog

All notable changes to the DrawIO Architecture Properties Plugin are documented here.

---

## [1.19.0] — 2026-12-13

### Added
- **Flow pages** — *Generate model page* also draws the model's flows on two more generated pages, *Flows – Software Systems* and *Flows – Workflow / Tier*. Flows drawn at lower levels and lifted connectors are projected up to the page's level. Each ordered pair of boxes gets one connector per direction with a key (`S1…` / `W1…`): solid when a flow is drawn at that level, dashed when it only exists through lower-level or lifted flows, thicker for more flows, red / orange when a connector has an error / warning. A key table under the diagram lists each key's underlying flows with their kind (declared, lifted, projected); clicking a row opens the page with its connectors selected, and an edge and its block link to each other. Boxes show *N internal flows*; on the Workflow / Tier page every Software System is a container, and flows of Nodes directly in a system attach to it. Only pairs are drawn, never multi-step routes (specs §10.10).

---

## [1.18.0] — 2026-12-13

### Changed
- **Model page drawn left to right** — the generated *Architecture Model* page is now a left-to-right tree, so large models no longer make it too wide: one column per level (Organization, Software System, Workflow / Tier, Service, Node) under a row of column headings, one row per leaf, each parent level with its first child. The width is fixed by the number of levels; only the height grows. Organizations are drawn one below the other with a rule between them, and Software Systems are spaced apart. Elements without a valid parent, with an unresolved parent or in a parent cycle are gathered in an *Unplaced* section at the end instead of extra trees to the right. Boxes are unchanged (specs §10.9).

---

## [1.17.0] — 2026-12-13

### Changed
- **A container at the wrong level no longer sets the parent** — a shape drawn inside a container whose level cannot contain it (e.g. a Node inside a Tier, or a Service directly inside a Software System) no longer takes that container as its parent, and the plugin does not climb to the containers above it. The Parent field shows the **Parent picker** instead, with a note naming the container, so the shape can be given its real parent without being moved. Applies to every level (specs §4.3, §5.1).
- **`HIER-001` names the wrong-level container** — when an element has no parent because it is drawn inside a container that cannot contain it, the finding names that container and its page, and links to the shape. Such shapes used to be reported as `HIER-002` (wrong parent level).
- **Cross-page sync** copies the explicit parent to shapes inside a wrong-level container, as it already did for shapes outside any container.

---

## [1.16.0] — 2026-11-25

### Added
- **Find tab** — a third panel tab finds a shape or connector on the page on screen by name, ID or label as you type, best match first (exact ID down to a loose letters-in-order match; case, accents and ID separators ignored). **↑ / ↓** centre the view on a result and flash it without selecting it; **Enter** or a click selects it, revealing it first if it is in a hidden layer or a collapsed group; **Esc** clears. Rows show the ID, level and *ignored* / *hidden* / *locked* badges (specs §5.8).
- **Lift cross-level connectors in bulk** — validation reports with connectors between elements at different levels (`FLOW-001`) offer a *Lift N cross-level connectors…* button. It previews every connector that can be lifted, with the pair it would be exported as, and ticks *Lift to common level* on the selected ones (one undo step per page), then re-runs the report. Connectors that cannot be lifted (no parent to climb through, a flow to itself, already covered by a lower-level flow) are listed with the reason (specs §10.7.2).

### Changed
- **Model page links open the shape** — each page named in a box's *Drawn on* tooltip line opens that page with the element's shapes selected and scrolled into view; the box's own link does the same for its first page (specs §10.9).
- **`HIER-001` / `HIER-002` say where the shape belongs** — orphan and wrong-parent findings name the legal parent levels, e.g. *Place it inside a Service or a Software System, or pick one in its Parent field.*
- **Read-only Parent field explained** — its tooltip says why it cannot be edited (inside a container: move the shape; Organization: no parent; no Level: set one first).

---

## [1.15.0] — 2026-11-25

### Changed
- **Connectors to shapes outside the model are skipped silently** — a connector with a loose end, or an end on an ignored shape or on a shape with no architecture property (an annotation; tags alone do not count), is left out of the export without a `PP-007` warning. The panel still says why it is not exported, without the ⚠ marker. `PP-007` remains for ends on shapes that carry some architecture property but cannot be exported (no ID, no Name/Level, invalid ID).
- **Clearer `WF-001` / `WF-003` messages** — `WF-001` names the Services drawn inside the Workflow that belong to another parent (and where that parent comes from), with links to them; `WF-003` says how the Service's parent was found (nesting or Parent property, and on which page) and lists the Workflow's other Services.

---

## [1.14.0] — 2026-11-23

### Added
- **Generate model page** — a new empty-state button draws the merged model of the whole file as a top-down hierarchy tree on a page named *Architecture Model*. Boxes show name, level, ID (and technology · provisioning for Nodes), are coloured by level and bordered red / orange / blue by their worst validation finding, with the messages in the tooltip and a link to the page the element is drawn on. Leaf children are stacked in a column to keep the tree narrow; elements without a resolvable parent start trees of their own. The page is wiped and redrawn on every run and is skipped by export, validation, push and sync. Flows are not drawn yet (specs §10.9).

---

## [1.13.0] — 2026-11-23

### Added
- **Lift to common level** — a connector between elements at different levels (e.g. a Service to another Software System whose parts are not known yet) can be ticked *Lift to common level* in the panel. The export then writes a flow between the ancestors of both ends at the same level, listing the original connection under the flow's new `lifted_from` field; a flow that exists only through lifting gets `declared: false`. Lifted connections are reported as advisories (`PP-010`); a lift already covered by a flow drawn at a single level is left out (`PP-012`); a lift with no parent to climb through is an error (`PP-011`). Requires the metamodel amendment for `declared` / `lifted_from` (specs §10.5.1).
- **Fix missing IDs** — validation reports with shapes that have Name and Level but no ID offer a *Fix N missing IDs…* button that previews and sets IDs for all of them, reusing the ID of the same element on other pages (specs §10.7.1).

---

## [1.12.0] — 2026-11-16

Aligns the plugin with the **Architecture Metamodel V1** (`docs/architecture-metamodel.md`). The export is now a single model of the whole file. **Breaking** for consumers of the 1.11 JSON export and for diagrams, which need element IDs (see *Upgrading* below).

### Added
- **Element IDs** (`prop_id`) — every shape has a stable, machine-facing ID (lowercase letters, digits, `-`, `_`, `.`), unique on its page and independent of the name. The missing-properties dialog suggests one from the Name and validates it as you type; the panel has an ID field. The same ID on several pages means the same element. Connectors may carry an optional ID.
- **Parent picker** (`prop_parent`) — a shape that is not drawn inside its container on a page can name its parent explicitly. The picker lists the elements of the whole file whose level may contain the shape. A container always wins; moving a shape into a container clears the explicit parent.
- **Technology registry** — Node technologies come from a configuration file installed next to the plugin (`config/architecture-config.example.js`, installed via *Extras → Plugins*). Technology becomes a dropdown showing each technology's kind; without a registry it stays free text. **Provisioning** is now a dropdown: `IAC`, `EXTERNAL`, `RUNTIME`. Values from earlier builds are kept and shown as *(unknown)*.
- **Validate model** button and a **validation report** — checks the model against the metamodel's rules (IDs, references, hierarchy, cycles, flow levels, Workflow connectivity, registry) and lists errors, warnings and advisories with their rule codes. Clicking a line jumps to the shape. Shown before every export and Confluence push; it never blocks them (*Export anyway*).
- **Workflow and Tier levels** — the combined *Pipeline / Workflow / Tier* level is split into **Workflow** and **Tier**, two alternatives at the same depth. The Level dropdown groups them under a *Workflow / Tier* heading.
- **Nodes directly in a Software System** — allowed as shared system infrastructure (e.g. a shared topic or key).
- **Ignore this connector** button in the panel, and a warning under *Connects* when a connector would not be exported as a flow.

### Changed
- **Architecture export is a YAML model of the whole file** — all pages are merged by element ID into one `{diagramname}.yaml` with `modelVersion: 1`, an optional `technologyRegistry: {name, version}`, `elements` (`id`, `name`, `type`, `parent`, `technology`, `provisioning`, `description`) and `flows` (`id`, `from`, `to`, `description`). Empty fields are left out instead of written as `null`. Connectors between the same two elements become one flow; flows across abstraction levels, to an Organization, or to the same element are left out and reported.
- **The export is saved through DrawIO's save dialog** (as a download) instead of being written next to the `.drawio` file, and **no PNG is written to disk**. This also fixes the export failing with "path not authorised" on recent DrawIO desktop builds.
- **Confluence push** uploads the whole-model `{diagramname}.yaml` and a PNG of the current page. Attachments named `{diagram}_{page}.json` by earlier versions are left in place.
- **Description is optional** for shapes and connectors. The missing-properties dialog now asks for Name, ID and Level, and is **never shown for connectors**.
- **Also in…** links pages where a shape with the same ID is drawn (previously: same Name and Level).
- **Cross-page sync** copies the ID (and the explicit parent where it applies); a complete source needs ID, Name and Level. The preview spells out ID changes (*changes ID old → new*), leaves out shapes that would not change, and lists groups whose sources disagree on the ID instead of syncing them.
- **Re-parenting** picks the innermost valid container when containers are nested, instead of reporting a conflict.
- **Level values are slugs** — stored and exported as `organization`, `software-system`, `workflow`, `tier`, `service`, `node`. Existing diagrams are migrated automatically when opened and on page switch (undoable, marks the file modified). *Pipeline / Workflow / Tier* becomes `workflow`; switch real tiers to **Tier** by hand.

### Fixed
- **Shapes inside an unnamed group lost their parent** — the parent now resolves to the nearest eligible ancestor.

### Upgrading
- Shapes from earlier versions have no ID: selecting one opens the dialog with a suggested ID. Until then they are left out of the export (reported as `PP-001`).
- Consumers of the 1.11 JSON export need updating to the YAML model.

---

## [1.11.1] — 2026-07-16

### Added
- **Direct download of the built plugin** — `dist/properties-plugin.js` is now committed to the repo and linked from the README, so users can install without cloning and building from source. Added `npm run build:dist` (writes the minified production bundle to local `dist/`, separate from `build`/`build:dev` which still write straight into DrawIO's plugins directory for local development).

### Fixed
- **Confluence attachment upload fails on repeat push** — pushing to a Confluence page a second time returned `HTTP 400: Cannot add a new attachment with same file name as an existing attachment`, because attachment uploads used `POST /child/attachment`, which Confluence's REST API only allows for first-time creation. Switched to `PUT` on the same endpoint, which Confluence resolves by filename and versions instead of rejecting.

---

## [1.11.0] — 2026-06-25

### Added
- **Pause / Resume toggle** — a **⏸ Pause** button in the panel footer suspends all selection-driven behaviour (property dialogs, panel population). While paused, shapes and connectors can be freely selected, moved, and rearranged without interruption. Clicking **▶ Resume** restores normal behaviour immediately. The paused/active state is persisted to `localStorage` (`drawio-pp-active`) and survives DrawIO restarts.

---

## [1.10.1] — 2026-06-23

### Fixed
- **Panel lockout after "Sync cross-page shapes"** — error paths in the sync button used `mxUtils.alert()`, which causes the same panel-lockout as the previously fixed export alert (commit `8eb06b8`): the native Electron dialog fires spurious events on dismissal that clear the graph selection and leave the panel stuck in disabled state. Replaced both alerts with an inline status line next to the button.
- **Panel stays disabled after "Sync to all matching pages"** — after switching to target pages and back, the panel relied on `setSelectionCell()` triggering the selection-change event chain to call `panel.populate()`. Multiple `selectPage()` calls made this chain unreliable. The panel is now re-populated directly in the restore timeout, regardless of whether the event fires.

---

## [1.10.0] — 2026-06-23

### Added
- **Cross-page property consolidation** — three layers of tooling to avoid entering the same properties on repeated instances of the same shape across pages. Two shapes are considered the same component if their visible label text and DrawIO shape type (`shape=X` style token) both match exactly.
  - **Layer 1 — auto-fill in Missing Properties Dialog** — when the dialog opens for a shape, the plugin scans all other pages for a vertex with the same label and shape type. If a matching shape with complete properties is found, the missing fields are pre-filled automatically and a blue *"Pre-filled from: [Page Name]"* banner is shown. If multiple pages match with different values, a dropdown lets the user pick the source before saving.
  - **Layer 2 — "Sync to all matching pages" button** — appears at the bottom of the *Also in…* section whenever the selected shape has all three properties set and at least one other page contains a matching shape. Opens a Sync Preview Dialog listing the target pages with per-row checkboxes before any write is made.
  - **Layer 3 — "Sync cross-page shapes" button** — shown in the empty panel state (no selection) for multi-page files. Scans the entire file, finds all shape groups with a fully-annotated source, and presents all proposed property copies in a single Sync Preview Dialog.
- **`src/SyncPreviewDialog.js`** — new shared modal for Layers 2 and 3. Shows a scrollable checklist of proposed writes (page, label, what will change). The modal stays open during writes so that page-switching is hidden from the user.
- **New helpers in `ShapeProperties.js`**: `getShapeTypeKey(cell)`, `getLabelText(cell)`, `findCrossPageMatches(ui, cell)`.

---

## [1.9.2] — 2026-05-30

### Changed
- **Tag-aware export filenames** — when a tag highlight is active at export time, the active tag name is appended to the base filename for both disk export and Confluence push: `{diagramname}_{pagename}_{tagname}.png/.json`. No change when no tag is active.
- **De-emphasised connector labels** — when a tag highlight is active, connector labels on non-matching connectors now fade to light grey (`fontColor` added to `DEEMPH_EDGE`) so they no longer compete visually with highlighted content.
- **De-emphasised connector lines made visible** — the de-emphasis opacity for connectors was raised from 40 to 60 and the stroke colour darkened slightly (`#BBBBBB`) so the connector line remains readable rather than nearly invisible.

---

## [1.9.1] — 2026-05-20

### Fixed
- **Confluence push now works** — three successive obstacles were diagnosed and resolved:
  1. DrawIO Desktop's `confluenceUpload` IPC action does not exist in this build; calls fell through the switch silently and returned HTTP 0.
  2. Switching to `fetch()` was blocked by DrawIO's `connect-src` Content Security Policy, which whitelists only `*.draw.io` and `*.diagrams.net`.
  3. Using Node.js `require('https')` in the renderer failed because the renderer runs with `nodeIntegration: false`.
- **Solution:** a `httpRequest` action was added to the `rendererReq` IPC handler in DrawIO Desktop's main process (`src/main/electron.js`). The main process is not subject to CSP and has full Node.js access. `https` and `http` are imported as top-level ESM imports (the main process uses `"type": "module"`; `require()` is not available). The renderer assembles the `multipart/form-data` body, base64-encodes it for IPC transport, and the main process sends the raw bytes to Confluence.

### Prerequisite
This release requires a patched DrawIO Desktop build with the `httpRequest` IPC action. See `drawio-desktop` branch `dev`, commit `8c435ed`.

---

## [1.9] — 2026-05-20

### Added
- **Confluence push** — a new *Confluence* section in the Properties tab lets users push the current page's PNG and JSON exports directly to one or more Confluence pages as attachments, without writing files to disk. Target pages are declared via a `confluence_page` diagram property (one Confluence page URL per line, must contain `/pages/{id}/`). Credentials (base URL, email, API token) are stored in `localStorage` and managed via a collapsible form in the panel. The push button is disabled until both credentials and at least one valid target page are configured. Progress and per-page results are shown inline.

### Changed
- **JSON export: `nodes` replaces `hierarchy` + `uncategorised`** *(breaking change for v1.8 consumers)* — the top-level JSON document now has a single `nodes` array instead of separate `hierarchy` and `uncategorised` arrays. A root node is any eligible shape whose draw.io parent is not itself eligible; root nodes are sorted by level depth and their subtrees are nested recursively. Every eligible shape appears exactly once.

---

## [1.8] — 2026-05-11

### Changed
- **Architecture export replaces Markdown report** — the export button (now labelled **Export architecture JSON**) produces a `.json` file instead of a `.md` file. The PNG export is retained. Both files continue to use the `{diagramname}_{pagename}` naming convention.

### JSON output format

The exported JSON document has five top-level fields:

| Field | Description |
|-------|-------------|
| `page` | Page name as shown in the DrawIO tab. |
| `generated` | Export date in `YYYY-MM-DD` format. |
| `hierarchy` | Array of Organisation-rooted shape trees (see shape node below). *(replaced by `nodes` in v1.9)* |
| `uncategorised` | Eligible shapes not inside any Organisation, sorted by level depth. *(replaced by `nodes` in v1.9)* |
| `connectors` | Named, non-ignored connectors (see connector entry below). |

**Shape node** (used in both `hierarchy` and `uncategorised`, recursively):

| Field | Type | Description |
|-------|------|-------------|
| `name` | string | `prop_name` of the shape. |
| `level` | string | `prop_level` of the shape. |
| `description` | string \| null | `prop_description`, or `null` if absent or blank. |
| `children` | array | Nested eligible model-children. Empty array if none. |

**Connector entry**:

| Field | Type | Description |
|-------|------|-------------|
| `name` | string | `prop_name` of the connector. |
| `description` | string \| null | `prop_description`, or `null` if absent or blank. |
| `source` | endpoint | Shape at the originating end. |
| `target` | endpoint | Shape at the receiving end. |

**Endpoint** (`source` / `target`): `{ "name": string, "level": string }`. If the endpoint shape is missing, not a vertex, marked as ignored, or has no `prop_name`, both fields fall back to `"anonymous"` and `"undefined"` respectively. If the shape has a name but no level, `"level"` is `"undefined"`.

### Eligibility rules
- **Shapes**: must have `prop_name` and `prop_level` set, and not be ignored.
- **Connectors**: must have `prop_name` set and not be ignored.

---

## [1.7] — 2026-05-11

### Added
- **Connector properties** — connectors (edges) now support **Name** and **Description** fields, editable directly in the Properties tab.
- **Missing properties dialog for connectors** — selecting a connector with an incomplete Name or Description triggers the same modal dialog as shapes. The Level field is omitted (connectors have no level). Dialog title reads *Connector Properties Required*.
- **Ignore / Un-ignore for connectors** — connectors can be marked as ignored from the dialog, suppressing future prompts. The Un-ignore button appears in the panel when an ignored connector is selected.
- **Connects section** — when a connector is selected, the Properties tab shows a *Connects* section with the source and target shape names rendered as clickable links. Clicking a link selects that shape and centres the viewport on it. Shapes with no name or marked as ignored appear as *anonymous* (grey italic, not clickable).

### Changed
- Selecting a connector now activates the **Properties tab** (previously auto-switched to the Tags tab). The Tags tab remains accessible.
- Level and Parent fields are hidden when a connector is selected; they are restored when a shape or no cell is selected.

---

## [1.6] — 2026-05-04

### Added
- **Tags system** — shapes and connectors can carry an optional `prop_tags` property (comma-separated tag names), editable in a new **Tags** tab.
- **Tag highlight engine** — select any tag from a dropdown and click **Activate** to visually emphasise all cells with that tag and de-emphasise everything else. **Clear** restores original styles. Both operations are undoable.
- **Two-tab panel** — the Properties panel is reorganised into a **Properties** tab (all existing fields unchanged) and a **Tags** tab (tags field + highlight controls).

### Fixed
- Tags input on connectors was not becoming editable due to a partial `style.background` override being unreliable in Electron; replaced with full `cssText` swap.

### Changed
- Panel height increased from 480 px to 580 px so the Connected shapes and Also in… sections are visible without manual resizing.
- Plugin version moved from the `mxWindow` title bar to a pinned footer at the bottom of the panel; the content area now scrolls independently.
- Architecture report PNG export uses a white background instead of transparent.

---

## [1.5] — 2026-04-27

### Added
- **Architecture report** — when no shape is selected, a *Generate architecture report* button appears at the bottom of the panel. Clicking it exports the current page as a PNG and produces a Markdown document embedding the image and listing all eligible shapes in hierarchy order (Organisation → Node), with descriptions and connections. Both files are saved next to the `.drawio` file using a `{diagramname}_{pagename}` naming convention.
- An *Uncategorised* section in the report covers shapes with properties that are not contained within any Organisation.

---

## [1.4.2] — 2026-04-20

### Changed
- Panel title renamed from *Properties* to **Architect toolset**.

---

## [1.4.1] — 2026-04-20

Initial release. Core features:

- **Properties panel** — persistent floating panel always visible while the plugin is loaded; shows Parent (read-only), Name, Level, and Description for the selected shape.
- **Level hierarchy** — Level is constrained to Organisation → Software System → Pipeline / Workflow / Tier → Service → Node. A shape may only be contained by a shape exactly one level above it.
- **Adopt Children** — bulk re-parenting of shapes at the correct child level whose bounding boxes lie fully inside the container.
- **Auto re-parenting** — changing the Level dropdown automatically finds and assigns the correct parent container.
- **Missing properties dialog** — modal prompt when a shape is selected with incomplete Name, Level, or Description. Shapes can be marked as *Ignored* to suppress the prompt.
- **Connected shapes** — lists all shapes connected to the selected shape via a connector, with directional arrows, shape name/level, and connector label.
- **Also in…** — lists other pages in the file containing a shape with the same name and level; each entry is a clickable link that navigates to that page and centres the viewport on the shape.
