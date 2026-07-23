# HissyCal — Testing

## Use Cases

Each use case includes acceptance criteria for automated testing. Narrative user scenarios (e.g. the graveyard-shift worker) belong in a separate product doc — these are structured for test authoring.

### UC-1: Drag item to a division band
Move an item from Holding or another division into a named band (e.g. Morning).

**Acceptance criteria:**
- Item appears in destination division
- Item is removed from source (Holding or original division)
- `division` field set to target division ID
- `startTime` preserved if item had one
- **Test type:** E2E (Playwright) — requires real drag coordinates

### UC-2: Schedule item to an exact time
Drag or type-prefix an item to pin it to a clock slot (e.g. 9:00 AM).

**Acceptance criteria:**
- `startTime` set to `"HH:MM"` format
- Item appears in the block whose time window contains that slot, or in the correct division
- **Test type:** Store unit test for `moveItemToSlot`; E2E for drag

### UC-3: Set item end time
Click the end-time label (or type an end time via prefix) to set or adjust `endTime`.

**Acceptance criteria:**
- `endTime` updated via `setItemTime`
- End-time label reflects new value
- **Test type:** Store unit test for `setItemTime`; Component test for TimeField

### UC-4: Reorder items within the same division
Drag one item above another in the same band to change visual order without changing time.

**Acceptance criteria:**
- Order in `DayData.items[]` changes
- `startTime` and `division` of both items unchanged
- **Test type:** Store unit test for `reorderDivisionItems`; E2E for drag

### UC-5: Promote from Holding to timeline
Drag item from Holding sidebar to a division band or exact slot.

**Acceptance criteria:**
- Item removed from `holdingItems`
- Item added to selected day's `items`
- `startTime` or `division` set appropriately
- **Test type:** Store unit test for `moveItemToSlot` / `moveItemToDivision`; E2E for drag

### UC-6: Send item back to Holding
Drag any day item to the Holding sidebar.

**Acceptance criteria:**
- Item removed from `DayData.items`
- Item added to `holdingItems`
- `startTime` and `division` cleared
- **Test type:** Store unit test for `moveItemToHolding`; E2E for drag

### UC-7: Nest items
Drag one item onto another to create a parent-child relationship. Tab to indent into previous sibling.

**Acceptance criteria:**
- Dragged item becomes last child of target
- Target's `expanded` set to `true`
- Item is removed from its original position
- Tab (keyboard): item becomes child of immediately preceding sibling in same division
- `> ` (line-start prefix): typing `>` then `Space` with the cursor right after it indents the same way as Tab and consumes the `>` (no literal space inserted); the surviving text is committed
- **Drag-nesting is block-children only.** Dropping onto an item inside a block nests it (block "inside" `SplitDropZone`). Dropping onto a top-level day item or an Inbox item **reorders** instead of nesting (see UC-22) — new nesting at those levels is keyboard-only (`Tab`).
- **Test type:** Store unit test for `nestItemInto`, `indentItem`; component test (`ItemRow.test.tsx`) for the `> ` prefix; E2E for drag

### UC-8: Dedent item
Shift+Tab promotes a nested item out of its parent.

**Acceptance criteria:**
- Item becomes next sibling of former parent in the sibling list
- Inherits parent's `division` if it had none
- `< ` (line-start prefix): typing `<` then `Space` with the cursor right after it dedents the same way as Shift+Tab and consumes the `<`
- **Test type:** Store unit test for `dedentItem`; component test (`ItemRow.test.tsx`) for the `< ` prefix

### UC-9: Keyboard creation, deletion, and merge
Enter creates a new sibling below. Backspace on empty item deletes it. Backspace at the start of a non-empty item merges it into the previous item.

**Acceptance criteria:**
- Enter at end of text: new empty item inserted below, focus moves to it; the original item keeps its children
- Enter mid-text: text splits at cursor; suffix becomes new item's text; cursor lands at position 0 of the new item. The original item's **children move down to the new item** (suffix text and children stay together); the original (prefix) item is left childless
- Enter at position 0 of a non-empty item: a new empty sibling is inserted *above* it (`createBefore`); the current item keeps its full text **and its children** and is pushed down; focus moves to the new empty item
- Enter at position 0 commits any typed-but-unsaved input text to the store *before* inserting the sibling above — moving focus unmounts the input before `onBlur` can read it, so without the eager commit a freshly typed (never-committed) item would lose its text entirely (both items end up blank)
- Backspace on empty item: item removed, focus moves to previous item
- Backspace at position 0 of non-empty item: current item's text appended to previous item, **the current item's children carried up to the previous item** (appended after any it already has), current item removed, focus lands at the join point in the previous item — the exact inverse of a mid-text split (split pushes children down; Backspace combines them back up)
- Backspace at position 0 is a no-op if there is no previous item (first item in list)
- Cmd+Delete / Cmd+Backspace: always deletes regardless of content, focus moves to previous item
- **Test type:** Store unit tests — `mergeIntoPrev` for merge incl. the children-carry-up undo case (see `mergeIntoPrev` › `carries the merged item's children up to the previous item`), `createBefore` for Enter-at-start, and `createItem(..., inheritChildren)` for the mid-text split child-move (see `createItem` › `moves children to the new item below when splitting`); component tests in `ItemRow.test.tsx` › `ItemRow Enter at start of text` for the eager text commit on Enter-at-position-0

### UC-10: Toggle done
Cmd+Enter or click bullet marks item done. Click again resets to todo.

**Acceptance criteria:**
- `state` cycles: `todo` → `done` (clicking done → `todo`)
- Done items show strikethrough text and dimmed duration line
- Block title struck through when done
- **Test type:** Store unit test for `toggleDone`; component test for the `Cmd+Enter` key handling is planned (no `ItemRow.test.tsx` yet)

### UC-10b: In-progress (doing) state
A third completion state, `doing`, sits between `todo` and `done`. It is set three ways: right-click the checkbox, the item-menu state picker (Todo / Doing / Done / Cancelled), or the inline `[.] ` prefix.

**Acceptance criteria:**
- Right-click on a task checkbox (a note's dash, or a block's accent line) toggles `doing` ⇄ `todo` (does not call `toggleDone`); it behaves the same in or out of select mode (selection lives on the right-edge circle, so the bullet is never repurposed)
- A `doing` task's checkbox shows a small filled dot and an accent-colored border; a `doing` note renders its dash as `•`; a `doing` block shows a dot on its accent line at the header. The text is **not** struck through or dimmed (it is not done)
- The item menu shows a Todo / Doing / Done / Cancelled state picker (replacing the old Complete/Uncomplete row); the current state is highlighted; choosing one calls `setItemState(id, state)` directly — for all item types incl. blocks
- Typing `[.] ` at the start of an item's text converts it to a task and marks it `doing` (`stripPrefix` → `markDoing`), mirroring `[x] ` (done) and `[ ] ` (todo)
- `setItemState(id, state)` sets any state directly, on day, holding, and nested items
- **Test type:** Store unit test for `setItemState`; `utils.test.ts` for the `[.] ` prefix; `ItemRow.test.tsx` / `CalendarItem.test.tsx` for right-click toggling (unaffected by select mode)

### UC-10b-2: Cancelled state
A fourth completion state, `cancelled`, marks an item that won't be done. It is set two ways: middle-click the checkbox, or the item-menu state picker (the Cancelled segment, shown after Done).

**Acceptance criteria:**
- Middle-click (`auxclick`, `button === 1`) on a task checkbox (a note's dash, or a block's accent line) toggles `cancelled` ⇄ `todo` (does not call `toggleDone`); it behaves the same in or out of select mode (selection lives on the right-edge circle, so the bullet is never repurposed)
- A `cancelled` task's checkbox shows an **✕ (cross)**; a `cancelled` note renders its dash as `✕`; a `cancelled` block shows an ✕ on its accent line at the header. The text **is** struck through and dimmed (like done), and the time label dims; the box is never filled
- The item-menu state picker shows a Cancelled segment (✕) **after Done**; choosing it calls `setItemState(id, 'cancelled')` — for all item types incl. blocks
- A `cancelled` timed item is not treated as the "current" item, and its duration line dims (like done)
- **Test type:** `ItemRow.test.tsx` / `CalendarItem.test.tsx` for middle-click toggling (set and clear) and selection suppression; `ItemMenu.test.tsx` for the Cancelled segment ordering; browser-verified end-to-end

### UC-10c: Block parity with tasks/notes
Blocks share most task/note behaviors. The block's **vertical accent line is its bullet**.

**Acceptance criteria:**
- **Accent-line bullet:** left-click toggles done, right-click toggles `doing`, middle-click toggles `cancelled`. It never toggles selection — selection is owned by the header row's right-edge select circle. A selected block gets a ringed outline.
- **Multi-select:** blocks can be selected via the right-edge select circle (or the menu "Select multiple", which is no longer hidden for blocks); Shift-click ranges include blocks.
- **Priority:** `! `/`!! `/`!!! `/`0! ` prefix in the block header sets priority (`onSetPriority`) and renders a badge, matching tasks.
- **Collapse/expand:** the header icon slot shows a chevron (children present) / add-child (no children) toggle; children render only when `expanded`. `convertItemType(id, 'block')` forces `expanded: true` so a converted task's children stay visible.
- **Backspace on an empty block** deletes it (focus moves to the previous item); **committing an empty time field** clears the block's time (`onClear` → `clearItemTime`).
- Deliberate non-parity (unchanged): `Enter` adds a child (not a sibling), no Enter-at-start-above, no Backspace-merge.
- **Test type:** `CalendarItem.test.tsx` (accent-line left-click=done / right-click=doing / middle-click=cancelled, select-mode, collapse hides children + expand affordance, priority badge, Backspace-on-empty delete); `store.test.ts` (`convertItemType` → block sets `expanded`); `ItemMenu.test.tsx` ("Select multiple" offered for blocks); browser-verified end-to-end.

### UC-11: Time entry via prefix
Typing `3pm `, `3pm-9pm `, or `- 9pm ` at the start of an item's text field auto-extracts the time.

**Acceptance criteria:**
- After typing a valid time prefix followed by a space, `startTime` and/or `endTime` are set
- Remaining text becomes the item's text
- Ambiguous times like bare `3:00` are rejected (no AM/PM suffix)
- **Test type:** Unit test for `parseTimeString`, `extractTimePrefixFromInput`; component test for the live ItemRow time-prefix behavior is planned (no `ItemRow.test.tsx` yet)

### UC-12: User-specified divisions (Phase 7)
The division bands (name, color, order, start/end window) and a global day-start hour are user-configurable via the ⚙ settings panel; config persists in the `hissycal-prefs-v1` prefs blob.

**Acceptance criteria:**
- Adding a division shows a new band immediately, tinted from its color
- Renaming/recoloring a division updates the band label, separator, and background live
- Reordering divisions updates both the DayView band order and `Cmd+Shift+↑/↓` cross-band move order
- Editing a start/end window (including extended `30:00`) updates the now-line/past-stripe
- Deleting a division moves its items to Anytime (`clearDivisionEverywhere`); a stale/unknown division id also renders under Anytime
- Setting day-start hour and opening a non-today day scrolls to the division containing that hour
- Divisions + day-start hour persist across reload; theme is unaffected
- Arbitrary hex colors tint correctly in all three themes (color-mix + `--division-bg-alpha`, no per-color CSS)
- **Test type:** Unit — `useSettings` (round-trip/coexist with theme), `flatDayOrder` custom order, `parseDivisionTime`, `clearDivisionEverywhere`, `moveItemSibling` cross-band; Component — `SettingsPanel`; manual E2E for scroll + color rendering

### UC-13: Backend sync & day export/import (Phase 9)
Optional server persistence (`VITE_API_URL`) + moving a day's items between instances.

**Acceptance criteria:**
- **Export day** downloads `{ hissycalDayTemplate: 1, items }` for the selected day (holding excluded); **Import day** appends a file's items to the *current* day with regenerated UUID ids (no collisions, even if the file reuses an existing id)
- Invalid/foreign import files are rejected (`parseDayTemplate`), not applied
- With `VITE_API_URL` set: app hydrates from `GET /api/state` on mount (selectedDate reset to today), debounce-PUTs changes once hydrated, never PUTs before the initial GET resolves, and falls back to the localStorage cache when offline; a null GET stays empty (no `sampleData`)
- The synced payload is content + a `settings` block, not view-state: toggling `expanded` or changing day does **not** PUT; local `expanded` is re-applied on hydrate
- **Settings sync (Phase 11-B):** the PUT body carries `settings: { divisions, categories, dayStartHour }`; hydrating a document whose `settings` is set adopts it into `useSettings`/the prefs blob without an echo PUT; a settings change fires a PUT; a server blob **without** `settings` (pre-11-B) keeps local settings and pushes them up on the next PUT. Theme is **not** included (stays device-local)
- Backend: `GET/PUT /api/state` requires a valid `API_TOKEN` (401 otherwise) and round-trips the blob
- **Conflict detection (optimistic concurrency):** a PUT whose `base_updated_at` matches the stored row succeeds; a stale base (another device wrote in between) — or a missing base when a row already exists — returns `409` with the current server `{ data, updated_at }`; `force: true` overwrites regardless. The client tracks the last-seen `updated_at`, sends it as the base, and on `409` pauses auto-save and surfaces a **Load latest / Keep mine** banner — *Load latest* adopts the server copy (discarding local edits), *Keep mine* force-PUTs local state. This prevents the silent cross-device clobber (edit desktop → edit stale mobile tab → mobile stomps desktop)
- Single-service: `GET /` serves the SPA, hashed assets under `/static/`, all on one origin
- **Test type:** Unit — `cloneItemsWithNewIds`/`parseDayTemplate`/`newId`/`stripViewState`/`collectExpanded`/`applyExpanded` (utils.test), `importDayItems` + backend-sync + conflict-resolution behaviors with mocked fetch (store.test); Django `APITestCase` (state/tests.py — base match/stale/baseless/force cases); manual — local single-service gunicorn smoke + Render deploy

### UC-15: Set & clear priority via keyboard
Typing `! `, `!! `, or `!!! ` at the start of an item sets priority 1/2/3; `0! ` clears it back to 0. The prefix is stripped from the text.

**Acceptance criteria:**
- `extractPriorityPrefix` returns `{ priority, rest }` for `! ` → 1, `!! ` → 2, `!!! ` → 3, `0! ` → 0; requires the trailing space; returns `null` for plain text or a prefix without a space
- `setPriority` updates the item's `priority` (day, nested children, and holding), leaving all other fields intact
- A priority badge (`!`/`!!`/`!!!`) renders for priority > 0
- **Test type:** Unit — `extractPriorityPrefix` (utils.test); Store — `setPriority` (store.test)

### UC-16: Clear an item's time
Committing an empty value in the time field (e.g. `←` into the field, delete the text, Enter) clears the item's time.

**Acceptance criteria:**
- `clearItemTime` removes both `startTime` and `endTime`, leaving other fields (text, division, children) intact
- Works on day items, nested children, and holding items
- **Test type:** Store — `clearItemTime` (store.test); component test for the empty-commit path in `TimeField` is planned

### UC-17: Move an item among siblings (keyboard)
`Cmd+Shift+↑` / `Cmd+Shift+↓` reorders an item within its sibling list; at a day band edge it crosses into the adjacent division.

**Acceptance criteria:**
- Same-division day items swap order; `division`/`startTime` unchanged
- Holding items swap order; children within one parent swap order
- At a band edge, the item moves to the adjacent division in the configured order (cross-band — see also UC-12)
- No-op at the first/last position with no adjacent band
- **Test type:** Store — `moveItemSibling` same-band + holding + child swap (store.test); cross-band order covered under UC-12

### UC-18: Re-schedule an item (item menu)
The item menu's "Re-schedule…" row — or the calendar quick-action button at the row's right edge — opens a modal that moves the item (from any day or holding) onto a target date and optional division.

**Acceptance criteria:**
- The hover-revealed calendar button (`RowQuickActions`, beside the time cluster) opens the same modal, on both surfaces (`ItemRow`, all types) and in both areas (day and Inbox)
- **Unified flow:** the month-grid calendar and free-text date field are at the **top** (default the logical today) and stay in sync — a calendar click fills the field; typing `YYYY-MM-DD` or any `Date`-parseable string moves the calendar
- Below the date picker, an **Anytime** button leads the **selected date's** effective divisions in order; clicking Anytime re-schedules to the selected date with no division, and clicking a division re-schedules to the selected date in that band — each commits immediately and closes the modal. There is no division `<select>` and no separate confirm button
- When the selected date is today, past divisions (window ended) show the diagonal stripe overlay and the current division is ringed; on any other date no now-based striping applies
- `rescheduleItem` extracts the item from wherever it lives and appends it to `days[date]`, setting `division` (or clearing it for Anytime) and **preserving `startTime`**
- Modal is portaled to `<body>`; its open state lives on the parent row so it survives the menu closing
- **Test type:** Store — `rescheduleItem` (cross-day + division, division-cleared, from-holding) in `store.test`; Component — `RescheduleModal.test.tsx` asserts a division click commits selected-date + division, Anytime commits date-only, division buttons follow the picked calendar date, and there is no dropdown/confirm button; `ItemRow.test.tsx` asserts the quick-action button opens the modal; E2E verified (calendar-on-top layout, pick day 20 → EVENING moves the item to that date + band)

### UC-19: Move to Inbox / Move to Today (item menu + row quick action)
A single, area-dependent menu row (above "Re-schedule…") — mirrored by a hover-revealed tray button at the row's right edge (`RowQuickActions`) — is the one-click counterpart to dragging an item between the day and the Inbox.

**Acceptance criteria:**
- A **scheduled** item (in a day) shows **Move to Inbox**; clicking it runs `moveItemToHolding`, which clears `startTime` and `division` and appends the item to `holdingItems`. "Move to Today" is not shown.
- An **Inbox** item (in holding) shows **Move to Today**; clicking it runs `rescheduleItem(id, todayISO())` with no division, landing the item in today's "Anytime" band (preserving `startTime`). "Move to Inbox" is not shown.
- The action mirrors on both surfaces (`ItemRow`, all types); `area` is propagated through `CalendarItem` so nested items report their true location.
- The right-edge tray button performs the same area-dependent action for that single item (it never consumes a multi-selection; the menu row handles bulk moves).
- **Test type:** Component — `ItemMenu.test.tsx` asserts the correct label per `area` and that the right callback fires with today's ISO date; `ItemRow.test.tsx` asserts the same for the quick-action button; the underlying `moveItemToHolding` / `rescheduleItem` actions are covered in `store.test`.

### UC-20: Delete an item (item menu)
The item menu's bottom row (red, below a divider) deletes the item immediately, with no confirmation — the one-click counterpart to the keyboard `Cmd+Delete`.

**Acceptance criteria:**
- Clicking **Delete** runs `deleteItem(id)` and closes the menu; the item disappears with no confirmation dialog.
- Deleting a block removes its children too (covered by the recursive `deleteItem` in `store.test`).
- The row appears on both surfaces (`ItemRow`, all types) and in both areas (day and Inbox).
- **Test type:** Component — `ItemMenu.test.tsx` asserts clicking "Delete" calls `onDeleteItem` with the item id; the underlying `deleteItem` action (including child removal) is covered in `store.test`.

### UC-21: Multi-select & bulk actions (Phase 10)
Select several items (menu "Select multiple" + the right-edge select circles, or Shift/Ctrl-click while editing) and act on all of them at once from any selected item's `⋯` menu — move, delete, re-type, re-state, or re-schedule.

**Acceptance criteria:**
- "Select multiple" in the item menu selects that item; the row is hidden only for already-selected items (it is now offered for blocks too — their header row carries the same select circle).
- Every row (task, note, and block header) has a **select circle pinned to its right edge** — revealed on row hover, always visible while a selection is active — and clicking it toggles that item's selection. The left **bullet** / block **accent line** is never repurposed: it always toggles done. The mode exits when the last item is unselected (circles revert to hover-only) — no separate unselect-all control.
- While editing an item, **Shift-click** on another item's text selects the inclusive range between them in flat visual order (day then Inbox; **blocks included**); **Ctrl/Cmd-click** selects the edited item + clicked item. Neither starts editing the clicked item.
- In a selected item's `⋯` menu, **every applicable row consumes the whole selection** in visual order and then clears it. Rows show an item count that drops to a plain label when N=1 (a sole selection still routes through the bulk action):
  - **Move** → "Move N items to Inbox/Today" (`moveItemsToHolding` / `rescheduleItems`).
  - **Delete** → "Delete N items" (`deleteItems`), no confirmation.
  - **Type picker** → converts all (`convertTypeForItems`); **State picker** → sets all (`setStateForItems`); **Priority picker** (None/!/!!/!!!) → sets all (`setPriorityForItems`), single-item via `setPriority` otherwise. No picker shows an "active" segment while multi-selecting.
  - **Re-schedule…** → "Re-schedule N items…"; the modal reschedules the whole selection (`rescheduleItems`). The row's right-edge quick-action calendar stays single-item.
- The **Link to above** and **History…** rows are single-item-only and are hidden while a multi-item selection is active.
- `deleteItems` removes every listed id from day + inbox trees; a selected child extracted after its selected parent is a harmless no-op. `setStateForItems` mirrors `setItemState` per id (terminal states sever the younger sibling's link). `convertTypeForItems` mirrors `convertItemType` (forces `expanded` for blocks). `setPriorityForItems` mirrors `setPriority` per id (sets 0–3, leaving unlisted items untouched). `moveItemsToHolding` clears `startTime`/`division`; `rescheduleItems` preserves `startTime`, applies a division when given. Unknown ids are skipped; all-unknown is a state no-op.
- The ⋯ menu button renders on gutter-less rows (the Inbox) so the actions are reachable there.
- **Test type:** Store unit tests (`moveItemsToHolding`, `rescheduleItems`, `deleteItems`, `setStateForItems`, `convertTypeForItems`, `setPriorityForItems`), utils (`rangeBetween`), component (`ItemMenu.test.tsx` bulk labels/visibility/routing incl. Delete/State/Type/Priority + Link/History hiding, `ItemRow.test.tsx` circle-vs-bullet + modifier-click); browser-verified end-to-end (bulk delete of a 3-item selection leaves only the unselected item; bulk priority !!! on two items badges both).

### UC-22: Item menu renders above lower divisions (all themes)
The ⋯ item menu must overlay everything below it, including later day divisions, regardless of theme. Previously, on the **Soft** theme only, a menu opened from a *past* division was clipped under the divisions below it (its lower rows — down to Delete — were unclickable), because the soft theme's `filter` on `.past-division` creates a CSS stacking context that trapped the in-flow `absolute` menu.

**Acceptance criteria:**
- `ItemMenu` is portaled to `<body>` (`createPortal`) and positioned `fixed` against its trigger's bounding rect (`anchorRef`); it opens downward and flips up only when there's no room below and there is room above.
- Opening the menu from an item in a *past* division on the **Soft** theme shows the full menu on top of the lower divisions; every row (incl. **Delete**) is clickable.
- The menu closes on scroll (it's `fixed`) and on outside `mousedown`; a click on the trigger itself is ignored by the outside-close handler so the trigger's own toggle isn't double-fired.
- **Test type:** Component — `ItemMenu.test.tsx` asserts the menu root is a direct child of `<body>` (escapes ancestor stacking contexts); browser-verified end-to-end on the Soft theme (menu opened from a past division overlays NOON/AFTERNOON/TWILIGHT, all rows reachable).

### UC-22: iOS keyboard auto-capitalization on new items (known limitation, not fixed)
On iOS Safari, pressing `Enter` to create a new item leaves the keyboard lowercase — it doesn't auto-capitalize a programmatically focused new field. This is **intentionally not worked around**, because it can't be: WebKit only re-evaluates the keyboard shift state on a *real* keystroke.

**Acceptance criteria:**
- Inline editing inputs (task/note rows, block header, Inbox add row) declare `autoCapitalize="sentences"` (native behavior; non-iOS keyboards capitalize the first letter). No JS rewrites the user's text.
- On iOS, the first letter of a brand-new item is **not** auto-capitalized; the user refreshes the shift by typing a character and deleting it, as in any web text field.
- Rejected approaches, all confirmed not to move the iOS shift state on-device — do not re-attempt without new evidence: toggling the `autocapitalize` attribute off→sentences; `execCommand` insert+delete (programmatic type+delete); `blur()`+immediate `focus()`; and a JS first-letter uppercase in `onChange` (worked, but reverted as unwanted "magic" editing of the user's text).
- **Test type:** None (no behavior to assert beyond the static attribute). Documented limitation; see SPEC.md → Keyboard Actions.

### UC-23: Right-aligned item times
Each item's `startTime`/`endTime` render as a combined label pinned to the **right edge** of the row, mirroring the division header's right-aligned clock. The left column is a narrow gutter holding only the `⋯` menu.

**Acceptance criteria:**
- A task/note/block with both times shows the combined range (e.g. `8am-9am`, `1pm-3pm`); with only a start it shows the start alone; with no time it shows a hover "Set time" clock button (gutter rows only).
- The right-side label aligns horizontally with the division header's live clock time. Bullet/text start near the left edge; the block accent bar and connector lines still align with child bullets (`MENU_COL_WIDTH` is the single source of the left-column width across `ItemRow`, `CalendarItem`, `AddItemRow`).
- Clicking the right-side time edits it inline; committing updates the label; clearing returns the hover clock button.
- **Keyboard nav follows the layout:** `→` at the end of the text/title jumps into the time field; `←` at the start of the time field commits and returns focus to the text (caret at the text's end). The field's entry select-all does not count as "at the start" (so a single `←` doesn't bounce straight back out). Mid-text `→` and mid-time `←` behave as normal caret motion.
- **Returning always lands focus on the text**, even though focusing the time field blurs the text input and exits edit mode (unmounting it): the back-nav re-enters editing via `onFocusItem(item.id, end)` when the text input is gone, and focuses it directly when it is still mounted. Regression-tested in `ItemRow.test.tsx` ("navigate-back from time re-enters text editing").
- Inbox (holding) rows are unchanged — no time column, `⋯` menu still reachable.
- **Test type:** Component (`ItemRow.test.tsx` range / start-only / "Set time" affordance / `→`-at-end opens time; `TimeField.test.tsx` `←`-at-start navigates back, select-all does not); browser-verified end-to-end (timed task, block with range, inline edit, keyboard round-trip, Inbox).

### UC-24: Categories (prefix tags) (Phase 11)
Define categories (shortcode + name + color) in Settings; an item whose text **starts** with `shortcode + space` shows that shortcode as a colored pill, while the shortcode stays editable as normal text.

**Acceptance criteria:**
- The ⚙ settings panel has a **Categories** section mirroring the divisions editor: color picker, shortcode field, name field, reorder (▲▼), add, delete. Edits persist to `localStorage['hissycal-prefs-v1']` via `useSettings` and apply live. **No categories ship by default** (`DEFAULT_CATEGORIES` is empty — the deployed app is shared/public-facing); deleting all categories persists an empty list.
- An item titled `HC ship it` renders `HC` as a pill (background `divisionBg(color)`, text = category color, `title` = category name) followed by `ship it`; this works for tasks, notes, **and** block headers.
- Matching is **case-sensitive** and exact-prefix: `hc ship it`, `HCship`, and a mid-string `do HC later` render plainly (no pill). First matching category wins.
- The shortcode is **literal text in `item.text`** — entering edit mode shows the raw `HC ship it` in the `<input>` (no pill), and the `HC ` characters can be navigated into and deleted like any text; there is no change to `CalendarItem` and no category store action.
- Deleting a category stops its pill from rendering but does not alter any item text.
- **Pill style & preview (Phase 11-C):** the pill uses a **soft theme-aware fill** (`categoryPillStyle` — color mixed ~30% into `--bg-surface`) with theme-ink text (`--text-1`) and a color hairline (the color pushed 30% toward the ink). Legible for any color in every theme — black/white included (no luminance math; pure CSS `color-mix`). The Settings color box is the live pill preview (shows the shortcode) and clicking it opens the native color picker; item pill and preview share `categoryPillStyle` so they match.
- **Test type:** Utils unit test (`matchCategoryPrefix`; `categoryPillStyle` fill / ink text / hairline formula); component (`SettingsPanel.test.tsx` render/edit-shortcode/reorder/add/delete; `ItemRow.test.tsx` pill on match, plain on non-match, raw shortcode in input while editing); browser-verified end-to-end incl. black/white categories in both themes.

### UC-25: Per-day division config (Phase 14)
Division config is per-day: the Settings list is the template for un-customized days; a day freezes (snapshots into `DayData.divisions`) when its windows are edited in-place, or when a Settings change stamps the outgoing config into today/past. Each division header shows its start–end window on the right, editable on click.

**Acceptance criteria:**
- Every division header shows its window at the right edge (`6am–12pm`; extended boundaries in `25:00` notation; `1440` shown as `12am` — `formatDivisionMinutes`); on the current division, the live red clock renders to the window's **left**
- Clicking the window swaps in an input pre-filled `HH:MM-HH:MM`; Enter/blur commits, Escape cancels, invalid input (am/pm, single time, garbage) reverts without committing (`DivisionTimeField`, strict `parseDivisionTime` on both ends)
- The first committed edit snapshots the day's full effective list with the change applied (`setDayDivisionWindow`, copy-on-write); later edits mutate the snapshot; the Settings template and other days are untouched; the day is created if not yet materialized
- A Settings divisions change first stamps the outgoing config into today + every materialized snapshot-less past day (`snapshotDivisionsThroughToday`); already-snapshotted days and future days are untouched — so the change reaches only future / never-customized days
- Deleting a division in Settings keeps it (and its items' band placement) on frozen days; `clearDivisionEverywhere` strips the id only from tracking days + holding
- Cross-band keyboard moves (`Cmd+Shift+↑/↓`), `flatDayOrder`, DayView rendering, and the Re-schedule modal all follow the **effective** list for the relevant date (`effectiveDivisions`)
- Per-day snapshots persist (localStorage) and sync (they ride inside `days` in the PUT payload — no migration)
- **Test type:** Utils unit tests (`effectiveDivisions`, `formatDivisionMinutes`); store tests (`setDayDivisionWindow` copy-on-write, `snapshotDivisionsThroughToday` stamping/no-op, scoped `clearDivisionEverywhere`, per-day `BAND_ORDER`); component (`DivisionTimeField.test.tsx` display/commit/revert/escape); browser-verified end-to-end (edit today's window → snapshot + frozen labels; Settings rename reaches tomorrow only)

### UC-26: Tap-friendly checkboxes
Task checkboxes (and note bullets / block spacers, which share the same constant) render at `BULLET_SIZE` = 16px so they're comfortable to tap on touch devices. All gutter alignment math (`bulletCenterX`, block droppable strip, holding-area drop bullet) derives from the same constant, so the layout stays aligned.

**Acceptance criteria:**
- The task checkbox button is 16×16px; inner glyphs (checkmark, ✕, doing-dot) scale with it
- `BULLET_SIZE ≥ 16` — guarded by a unit test so a future tweak can't silently shrink the tap target
- Checking a task off, the doing dot, cancelled ✕, and note bullet all render centered in the larger box
- Block accent lines and child connector lines still align with the bullet column (alignment derives from `BULLET_SIZE`)
- **Test type:** Component test (`ItemRow.test.tsx` checkbox size); browser-verified end-to-end (checkbox renders 16px, done state checkmark scales)

### UC-27: Logical day boundary — "day starts at" rollover (Phase 12-B)
The day-start hour (⚙ settings, default 6 AM) defines when "today" rolls over: between midnight and the day-start hour the app still treats **yesterday** as today, matching the extended Midnight/Graveyard bands (24:00–30:00).

**Acceptance criteria:**
- Opening the app at e.g. 1 AM with a 6 AM day start lands on **yesterday's** page; the header Today button is disabled there and enabled on every other date, and clicking it returns to the logical today.
- On that page, the now-clock/current-division highlight sits in the extended bands (1 AM → 25:00 in Midnight/Graveyard); divisions ending earlier are past-striped; current-block detection works for blocks with extended times.
- At/after the day-start hour, "today" is the plain calendar date and minutes are un-extended; a day start of 0 makes midnight roll over immediately.
- Every "today" target agrees: initial `selectedDate`, Today nav, `isToday`/`isPastDay`, Move to Today (menu row, quick action, bulk), and the Re-schedule modal's division striping (when its selected date is today, it stripes by logical minutes).
- Zero-arg `todayISO()` reads the day-start hour from the prefs blob (`readDayStartHour`), falling back to 6 when absent/malformed.
- **Test type:** Utils unit tests (`todayISO`, `logicalNowMinutes`, `readDayStartHour` in `utils.test.ts`); store/component tests pinned to the logical today (`store.test.ts`, `ItemMenu.test.tsx`); browser-verified at a real past-midnight clock (00:13) incl. flipping the setting to 0 and back.

### UC-29: Linked items — sibling locks / chains (Phase 15)
A *linked* item (`linked: true`) depends on the sibling directly above it (its **elder**). It stays **locked** (greyed, with a chain glyph) until the elder is done/cancelled, then un-greys but stays linked. Consecutive linked siblings form a **chain**; the chain drags as a unit.

**Acceptance criteria:**
- Typing `+ ` at the start of an item links it to the item above (its text is preserved, the prefix consumed); `0+ ` unlinks. The item menu shows **Link to above** / **Unlink from above** (label keyed off `linked`) and routes `onSetLinked`.
- A linked item whose elder is `todo`/`doing` renders dimmed (0.5 opacity) with a **connector line between its checkbox and the elder's** (a small link glyph centered in the gap, drawn in `CalendarItem`). Completing or cancelling the elder **severs the link** (`severLinkToYounger`): the connector disappears, the younger un-greys, and it is no longer linked — re-opening the elder does **not** re-lock it.
- Severance is per-immediate-elder: in a chain A→B→C, completing the **mid-chain** B severs only B→C (C becomes the new head, still locked until B… now done); completing the head A frees B and leaves B→C intact. Linking the first item in a group is a no-op (no elder → never locked, no connector).
- A locked item's checkbox stays clickable (left = done, right = doing, middle = cancelled) — the dim is opacity, not `pointer-events`.
- Lock is **purely derived** from the elder's state (`elderState` prop → `isLocked = linked && elder && !isTerminalState(elder)`); no completion state is stored or migrated. `linked` is an optional field — no storage-key bump; rides the synced doc and localStorage free.
- Dragging any chain member relocates the **whole chain**, contiguous and in order: `handleDragEnd` moves the head via the normal drop rules, then `placeAfter` re-attaches the tail (functional `setState` composes the moves). Dropping a chain onto one of its own members is a no-op. *(The drag preview is single-item for now — see Phase 13.)*

**Chain integrity across mutations (Phase 15.1):**
- **R1 (splice preserves):** creating an item *between* two chained items (`Enter` on the elder, `createBefore`, or dedenting *into* the chain) links the new item so the chain stays connected; creating after the last member (nothing linked below) stays unlinked. Same-division gated at the day's top level.
- **R2 (leaving clears):** indenting a linked item (it becomes a child), nesting it, or moving it out alone (Inbox / division / reschedule / slot) clears its `linked`.
- **R3 (chain-preserving moves):** `Cmd+Shift+↑/↓` on a chain member moves the **whole chain** as a block past one neighbor, keeping order + links; at a band edge it re-homes the whole chain to the adjacent division. A bulk multi-select move keeps `linked` on a member iff its elder is also in the selection (whole chain → preserved with the head cleared; partial → orphaned member cleared).
- **R4 (head self-heals):** deleting an elder or reordering a member to first leaves it an unlocked head (rendered via `elderState == null`) — no stale lock.
- **Test type:** Utils unit tests (`resolveSiblings` / `prevSiblingId`); store tests (R1 create-between / end-of-chain / `createBefore` / `dedentItem`; R2 `indentItem` / `moveItemToHolding` / `rescheduleItem` clears; R3 bulk whole-vs-partial chain + chain-aware `moveItemSibling` same-band block-move and band-edge re-home); browser-verified live (`Enter` on the elder inserts a linked item between; `Cmd+Shift+↓` slides the whole chain past a neighbor with links intact).
- **Test type (Phase 15):** Utils unit tests (`extractLinkPrefix`, `isTerminalState`, `chainIds`, `findChain` incl. division-bounded / nested / holding); store tests (`setLinked`, `placeAfter` reorder/into-Inbox/nested + the chain-reassembly composition); component (`ItemMenu` Link/Unlink label + routing, `ItemRow` checkbox-still-clickable while locked); store tests for sever-on-complete (`toggleDone` / `setItemState cancelled` unlink the younger; `doing`/`todo` don't; re-open doesn't re-link); browser-verified end-to-end (connector line + centered glyph between checkboxes, completing the head severs the link, mid-chain sever, `+ ` link preserving text, menu unlink).

### UC-28: Anytime band placement & reveal
The "Anytime" band (items with no division, or a division id unknown to the day) leads the timeline — rendered **before** the first division — and stays hidden until it's needed.

**Acceptance criteria:**
- On an empty day, no Anytime band is shown; the first division (e.g. Morning) leads the timeline.
- An item with no/unknown division shows the Anytime band **above** the first division, containing that item.
- During a drag, the Anytime band appears (it's a drop target) even when empty, with the dashed drop placeholder.
- Pressing `↑` while editing the day's **first** item, when Anytime is empty, reveals the band and focuses a new empty Anytime item (`onRevealAnytime`); it's a no-op when Anytime already has items (the first item is then itself in Anytime).
- `flatDayOrder` lists Anytime items first, then divisions in order; an unknown division id is bucketed into Anytime.
- The Re-schedule modal's division list leads with an **Anytime** button (re-schedules to the selected date with no division), followed by that date's effective divisions.
- **Test type:** Utils unit tests (`flatDayOrder` Anytime-first + unknown-division bucketing in `utils.test.ts`); browser-verified end-to-end (hidden-when-empty, band above Morning when populated, `↑`-from-first-item reveal + focus, modal Anytime button).

### UC-14: Backfill / akrasic bankruptcy (future)
Mark a period as "lost" — collapses to a greyed-out bullet.

### UC-15: Mobile-responsive header & Inbox
The header and the Inbox (Holding) sidebar stay usable from phone width up.

**Acceptance criteria:**
- Header stays on a single row at 375px: the secondary controls (theme, settings, Vacuum) collapse into a `⋯` overflow menu; the full inline toolbar only appears at `xl` (≥1280px)
- The overflow menu (`aria-label="Menu"`) is closed by default, opens on click exposing all secondary controls, and closes on re-click, on choosing an item, or on backdrop tap
- The "HissyCal" wordmark is hidden below `sm`; the date label never wraps
- The expanded Inbox never exceeds the viewport width (`max-w-full`); its collapse (Hide Inbox) and "+" controls remain on-screen and tappable at 375px
- Collapsing returns the sidebar to the 28px rail
- **Test type:** Component test (`App.test.tsx`) for the overflow menu open/close; manual/E2E for breakpoint layout at 375 / 768 / 1280

### UC-22: Reorder within the Inbox (no nesting via drag)
Drag one Inbox item above/below another to change its order. The Inbox uses the same plain sortable reorder as a top-level division band — there is no "beside / inside" split drop target, so dragging never nests one Inbox item into another.

**Acceptance criteria:**
- Dropping an Inbox item onto another Inbox item reorders the **active inbox's** items (`reorderHolding`); no `SplitDropZone` ("beside"/"inside") appears while hovering an Inbox item
- Dragging does **not** create new nesting in the Inbox; new nesting there is keyboard-only (`Tab` / `> ` prefix, see UC-7)
- An already-nested Inbox child can still be promoted by dragging it out onto the empty Inbox surface (`unnestItem`)
- Dropping a day item onto an Inbox item moves it to whichever inbox is **active** (`moveItemToHolding`, clearing `startTime`/`division`), consistent with dropping on the empty Inbox surface (UC-6)
- **Test type:** Store unit test for `reorderHolding`; E2E for drag

### UC-30: Multiple, switchable, CRUD-able inboxes (Phase 19)
The single "Inbox" holding area is replaced by multiple named inboxes — exactly one shown at a time via a switcher in the panel header, with add/rename/delete.

**Acceptance criteria:**
- The panel header shows the active inbox's name as a clickable trigger; clicking opens a popover listing every inbox with its live item count
- Clicking a different inbox row switches to it immediately (no confirm step) and the panel's contents update to that inbox's items
- The name is inline-editable in the popover; edits apply live to the panel header
- "+ New inbox" creates an empty inbox and switches to it immediately
- The `×` delete control is disabled (with an explanatory tooltip) while the inbox has items, or while it is the only remaining inbox; deleting an empty, non-last inbox removes it and, if it was active, falls back to another remaining inbox
- "Move to Inbox" (item menu / row quick action) always lands the item in whichever inbox is currently active, not a fixed default
- A pre-Phase-19 `holdingItems` blob (localStorage or a legacy synced document) loads cleanly into a single default inbox with no data loss, on both the local-cache and backend-hydrate paths
- **Test type:** Store unit tests (`store.test.ts` — migration ×4, CRUD ×6, active-inbox scoping, cross-inbox generic operations, `moveItemToHolding` targeting); `utils.test.ts` (`normalizeInboxes` ×5); component tests (`InboxSwitcher.test.tsx` ×7); browser-verified end-to-end (switch, rename, add, delete-blocked/allowed, migration of the shipped sample data on load).

### UC-31: Vacuum — sweep unfinished items from past days (Phase 20)
A one-click header action that collects every unfinished item from previous days into a freshly created, auto-named inbox.

**Acceptance criteria:**
- Clicking "Vacuum" creates a new inbox named "Vacuumed `<today's ISO date>`" and switches to it, un-collapsing the sidebar if it was hidden
- Every top-level `todo`/`doing` item on a day before today moves into the new inbox, in day-ascending then original order, with its own `startTime`/`division`/`linked` cleared but its subtree otherwise intact
- A `done`/`cancelled` item stays on its day, but its individual `todo`/`doing` children are still swept out (a finished block can shed unfinished children while keeping the finished ones)
- Today and future days are never touched, even if they hold unfinished items
- Running Vacuum with nothing unfinished in any past day creates no new inbox (no-op); running it twice in a row is idempotent (the second run finds nothing left)
- No confirmation dialog before running
- The header no longer shows Export day / Import day / Save / Reset (desktop toolbar or mobile overflow menu) — their store actions remain in `store.ts`, just unwired from the UI
- **Test type:** Store unit tests (`store.test.ts` — basic sweep, recursive block split, today/future untouched, no-op guard, idempotency); `App.test.tsx` (overflow menu shows only Settings + Vacuum); browser-verified end-to-end.

### UC-32: Item history / provenance (Phase 21)
The item menu's "History…" row opens a read-only modal showing when an item was created and any day/inbox-changing moves it's had — not a full field-edit audit trail.

**Acceptance criteria:**
- A newly created item's history shows exactly one "Created" entry with a real timestamp
- Moving an item to a different day (`rescheduleItem`), to/from an inbox (`moveItemToHolding`, or `rescheduleItem` pulling from an inbox), or dragging it directly onto a division/time slot from a different day/inbox (`moveItemToDivision`/`moveItemToSlot`) each append a "Moved: `<from>` → `<to>`" entry
- A same-day division or time change does **not** append an entry — only a day- or inbox-**identity** change counts as "moved"
- Running Vacuum appends a "Vacuumed from `<origin day/division>`" entry (not a generic "Moved" one) to each swept item
- An inbox's name in a history entry reflects what it was called **at the time of the event** — renaming or deleting that inbox later doesn't change past entries
- History is capped to the most recent 20 entries per item; older entries fall off silently
- An item created before this phase shipped (no `history` field) shows "No history recorded for this item." rather than erroring
- **Test type:** Utils unit test (`appendHistory` cap/append in `utils.test.ts`); store unit tests (`store.test.ts` — creation stamps, move stamps at every relocating action, same-location guard, bulk variants, cap, vacuum entries); component tests (`ItemHistoryModal.test.tsx` — empty state, each entry type rendering, close; `ItemMenu.test.tsx` "History…" row); browser-verified end-to-end (create → History shows "Created"; move to Inbox → History shows both entries).

---

## Testing Strategy

### Layers

**Unit tests (Vitest + jsdom)**
- `utils.test.ts` — all pure functions (time formatting, parsing, navigation order)
- `store.test.ts` — all store actions via `renderHook` + `act`
- Target: fast, no I/O, no rendering required

**Component tests (Vitest + @testing-library/react + @testing-library/user-event)**
- `SettingsPanel.test.tsx` — division add/reorder/rename/recolor, time commit/revert, day-start, backdrop (exists)
- `useSettings.test.ts` — prefs round-trip, coexistence with theme, malformed-data fallback (exists; under `hooks/`)
- `ItemRow.test.tsx` — right-edge select circle vs. always-toggle-done bullet, `> `/`< ` indent prefixes, modifier-click selection, right-aligned time, iOS autocapitalize, in-progress (doing) right/middle-click (exists)
- `CalendarItem.test.tsx` — block accent-line bullet (left/right/middle-click always toggle state; selection via right-edge circle), collapse hides children, priority badge, Backspace-on-empty delete, unified children path + nested blocks (exists)
- `InboxSwitcher.test.tsx` — row rendering + item counts, click-to-switch, inline rename, delete disabled when non-empty/last-remaining, "+ New inbox" (exists)
- `ItemHistoryModal.test.tsx` — empty state, Created/Moved/Vacuumed entry rendering, close (exists)
- Target: verify DOM updates and event-driven state changes
- *Coverage note:* keyboard behavior is also verified at two lower levels — the pure parsers (`stripPrefix`, `extractPriorityPrefix`, `extractTimePrefixFromInput`, `parseTimeString`) in `utils.test.ts`, and the store actions they drive (`setPriority`, `clearItemTime`, `setItemTime`, `createItem`, `deleteItem`, `indentItem`, `dedentItem`, `moveItemSibling`, merge via `editItem`+`deleteItem`) in `store.test.ts`.

**E2E tests (Playwright — future phase)**
- Drag-and-drop flows (UC-1 through UC-6)
- "No dead zones" drag surface validation
- Visual regression snapshots
- Why Playwright: dnd-kit uses real pointer coordinates; jsdom has no layout engine so drag targets always have zero dimensions, making unit/component drag simulation unreliable.

### Test file locations
```
frontend/src/
  utils.test.ts                  (exists)
  store.test.ts                  (exists)
  hooks/
    useSettings.test.ts          (exists)
  components/
    SettingsPanel.test.tsx       (exists)
    ItemRow.test.tsx             (planned)
    CalendarItem.test.tsx        (exists)
    InboxSwitcher.test.tsx       (exists)
    ItemHistoryModal.test.tsx    (exists)
```

### Setup
- Runner: Vitest (Vite-native; zero config overlap with the build)
- Environment: jsdom
- Matchers: @testing-library/jest-dom
- Config: `frontend/vitest.config.ts`
- Scripts: `npm test` (watch), `npm run test:run` (CI)
