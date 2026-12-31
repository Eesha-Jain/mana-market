# Manage page redesign proposal

## Goal

Make Manage feel like one workspace for moving a large inventory through its next step. The current page has useful features, but many of them are presented as separate bordered panels, button clusters, menus and filter groups. This creates a blocky visual rhythm and makes it hard to tell which controls matter for the current task.

The redesign should make the inventory the main surface. Keep routine work in the open, show controls when they are relevant, and let each section earn its space. The target workflow is still reviewing, correcting, comparing and organizing hundreds of listings efficiently.

## Design direction

- Use one page surface with clear horizontal sections. Use whitespace, alignment, subtle dividers and typography to create hierarchy instead of wrapping each group in a card.
- Keep the current workflow stage visible. Make Draft, Reviewed, Ready and Live feel like stages in one process, with item counts and a clear active state.
- Keep one primary action visible for the active stage. Put less frequent actions behind one clearly named menu, and show selection actions only after selection.
- Prefer inline controls for common edits. Keep full item editing and detailed comparison available without making every tool visible at once.
- Make scope explicit wherever an action can affect many items. Show the item count and the affected set before a bulk action.
- Use compact, consistent icon buttons only for familiar actions. Every icon button needs an accessible name, tooltip and visible keyboard focus.

## Proposed page structure

```text
Manage items                                               Upload items

Draft  12       Reviewed  4       Ready  3       Live  28

Search inventory…                         Filters  Display  Sort
Tags: [Foil ×] [Commander ×] [Clear]

Drafts · 12 items needing review                    Review next →
3 lookups running · 2 need attention                View details

□  Item title                            $12.00   Qty 1   Needs condition
□  Item title                             $8.00   Qty 2
□  Item title                            $15.00   Qty 1   Match needs review
```

The lookup summary appears only while work is running or when there is a problem. Its details open on request. If filters are inactive, do not reserve a row for empty filter chips. Keep the search field visible and let the filter control show a count when filters are active.

## Reduce the number of visible controls

### Page header and workflow stages

- Keep the page title and Upload items action in one quiet header row.
- Present the four workflow stages as a single connected navigation strip. Use count, label and selected state; avoid enclosing each stage in its own card.
- Put stage-specific primary actions near the list heading. Drafts can show Review next. Ready can show Export or list. Keep secondary actions in a stage menu.
- Avoid repeating a workflow action in the page toolbar, selection toolbar and each row. Define one location for each scope.

### Search, filters and display settings

- Search should be the only always-visible control row beside a compact Filters button and a Display control.
- Put secondary filters such as tag, attention state and Live status into a short, labeled filter panel. Keep selected filters visible as removable chips below the search row.
- Add Clear filters only when filters are active. Do not render every tag as a permanent button when there are many tags; show selected tags and let the filter panel search the full tag set.
- Put card/table choice and page-size preference in Display. Keep sort close to the list heading or as a sortable column header, not as a separate control cluster.
- Preserve filter state while editing an item and returning to Manage. Make it clear when the current results are filtered.

### Selection and bulk actions

- Keep row selection separate from opening the item. Use an independent checkbox and a clear title button or link.
- When nothing is selected, do not show bulk edit controls.
- When items are selected, reveal one contextual action bar with the selected count, the next valid action, Clear selection and a More actions menu.
- Make scope labels concrete, for example “Move 8 selected to Ready” or “Queue all 24 reviewed items.” Avoid generic actions whose target changes based on hidden selection state.
- Keep bulk price and condition controls out of the main page until a selection exists. Preview how many selected items will change and identify items that cannot be updated.
- For destructive actions, state the exact count and effect in the confirmation. Offer undo when the action can safely be reversed.

## Make the inventory less blocky

### Default list

Use a dense, calm list as the default for processing a large inventory. Each item should read as one row with a consistent rhythm:

```text
□  [thumbnail]  Item title and set · identifier                $12.00  Qty 1
                  Needs condition · Match confirmed
```

- Keep the title strongest, then price and quantity. Put condition, status and exceptions on a quieter second line or compact metadata area.
- Show a small thumbnail only when it helps identify an item. Avoid large image wells that consume vertical space in a 200-item review.
- Use one short attention label for the most actionable issue. Avoid multiple badges for facts already implied by the current workflow stage.
- Keep inline price and quantity editing discoverable with a visible focus state and clear save/cancel controls. Use the full editor for title, match and image changes.
- Make row height compact but comfortable for mouse and touch. Preserve a clear keyboard focus target for title/open, selection and any row menu.

### Optional card view

Keep card view for visual browsing, but make it a deliberate display choice. Use a consistent image area, title, price and one attention state. Put secondary actions in a row menu rather than a stack of buttons on every card. Avoid placing controls on top of the image where they obscure the product.

### Tables

If table view is selected, keep it useful for comparison: title, price, market price, quantity, condition and attention. Allow sorting on meaningful columns. Keep search and filters consistent with the list view. Avoid repeating the workflow-stage name in every row when the active stage already communicates it.

## Make each stage answer “what should I do next?”

### Draft

- Lead with Review next and the number of items needing attention.
- Show why an item needs review with one concise label, such as Missing condition, Price needed or Match uncertain.
- Keep multi-item review optional. Offer batch changes only after selecting a group and preview the affected count.
- Preserve later/deferred items in Drafts and make them easy to revisit.

### Reviewed

- Keep the list focused on reviewed items and a clear next step: queue selected items or queue all reviewed items.
- Do not show both actions at equal emphasis unless selection exists. With a selection, name the selected count; without a selection, name the full scope.

### Ready

- Make export/listing a short, guided path: choose a method, review the number of items and destination, then confirm.
- Keep marketplace checkboxes and export options out of the main toolbar until the user starts this path.
- Explain whether the action exports a file, opens a guided listing flow or publishes externally. Never imply an external listing has been completed when it has not.

### Live

- Default to browsing live and sold items. Keep refresh status available as a compact icon action with a tooltip.
- Move maintenance such as sold status checks and cross-platform delisting to a clearly named menu.
- Keep destructive or cross-platform actions explicit about which selected items and marketplaces they affect.

## Visual hierarchy and tone

- Use a restrained accent color for the active workflow stage, the primary action and the most important attention state.
- Use stronger text weight for item titles, price and stage headings. Use muted color for secondary metadata, not for primary instructions or disabled-looking controls.
- Replace nested panels with thin dividers and spacing. Reserve filled backgrounds for selection, active filters, warnings and the contextual bulk-action bar.
- Align list columns so prices and quantities can be scanned down the page. Use tabular numerals for amounts.
- Keep icons consistent in size and stroke. Pair unfamiliar or consequential actions with text.
- Reduce animated movement. Respect reduced-motion settings and keep progress feedback stable while background lookups run.

## Responsive behavior

- At narrow widths, keep workflow stages horizontally scrollable or wrap them without turning each stage into a large card.
- Keep search full width. Put filters and display in compact, reachable controls below it.
- Let the bulk-action bar wrap and remain readable without covering focused rows.
- In compact list rows, show title, price and attention first. Put secondary metadata and row actions beneath or in a menu.
- Verify at 320 CSS pixels and 200% zoom. Ensure horizontal table scrolling is intentional and announced, or switch to a stacked row layout.

## Interaction and accessibility requirements

- Use semantic headings and real buttons/links. Row selection must not be nested inside a button that opens the item.
- Keep visible focus and sensible focus order when filters, menus and contextual actions appear.
- Announce meaningful lookup progress and bulk-action results without repeatedly interrupting the user.
- Keep active filters visible and provide a clear way to remove each one and reset all filters.
- Explain why a primary action is disabled next to that action. Link the explanation to the field or item that needs attention when possible.
- Ensure icons have accessible names, tooltips and adequate target size. Do not rely on color alone for selected state or attention.
- Preserve list position and search/filter state after closing the editor. Restore focus to the item that was opened.

## Suggested implementation sequence

1. **Flatten the shell.** Reduce panel borders and nested backgrounds around workflow tabs, filters, lookup status and stage actions. Align those sections to one shared page surface.
2. **Consolidate the toolbar.** Keep search, Filters, Display and Sort in one predictable area. Move infrequent controls into labeled menus. Show active filters as removable chips.
3. **Simplify the default list.** Make a compact row view the first impression, with clear title opening, independent selection, aligned price/quantity and one attention label. Keep visual cards optional.
4. **Make bulk actions contextual.** Show one action bar only after selection and make the scope and count explicit. Separate destructive actions from routine stage movement.
5. **Streamline stage-specific paths.** Give Draft, Reviewed, Ready and Live one clear primary action each. Move maintenance and less common operations to secondary menus.
6. **Validate with real batches.** Compare the new page with a realistic 200-item inventory. Test fast review, editing, filter recovery, bulk updates, export, keyboard use and resuming after interruption.

## Research notes: color, icons and dense layouts

The recommendations below draw from established admin and design-system patterns. They are references for this interface, not templates to copy wholesale.

### What other dense interfaces do

- **Shopify Index table** treats search, filtering, sorting and bulk actions as parts of one collection-management surface. It uses row checkboxes for bulk selection, supports row actions and pagination, and reserves its filter composition for a small set of promoted filters. This supports keeping the inventory list as the visual center and reducing the number of always-visible filter controls. [Shopify Index table](https://shopify.dev/docs/api/app-home/latest/patterns/compositions/index-table), [Shopify Index filters](https://polaris-site-prod-kit.shopify.dev/components/selection-and-input/index-filters)
- **Carbon DataTable** separates the table toolbar for global table actions from a batch-action bar that appears after rows are selected. It also supports row selection, sorting, search and overflow actions. This is a strong model for separating page-wide controls from selection-specific actions. [Carbon DataTable usage](https://carbondesignsystem.com/components/data-table/usage/), [Carbon React DataTable](https://github.com/carbon-design-system/carbon/blob/main/packages/react/src/components/DataTable/DataTable.mdx)
- **Atlassian status lozenges** use compact labels and a small, reusable set of status appearances. Its guidance describes color as a fast recognition aid while retaining the status word. This fits short labels such as “Needs match” and “Ready” better than large colored cards. [Atlassian Lozenge](https://atlassian.design/components/lozenge/lozenge/)
- **Material chips** are intended for entering information, making selections and filtering. That supports using chips for active filters and selected item tags, while keeping their actions clear. [Material 3 Chips](https://m3.material.io/components/chips/specs)

### Color should create hierarchy, not more decoration

Use the app’s warm neutral surfaces for most of the page. Reserve stronger color for a few jobs that need quick scanning:

| Role | Suggested treatment | Example |
| --- | --- | --- |
| Current workflow stage | One clear accent on the active stage label and underline | Reviewed is active |
| Needs attention | Amber tint plus a short label and, when useful, a warning icon | “Needs condition” |
| Problem or blocked action | Red tint plus a direct explanation | “Lookup failed” |
| Complete or confirmed | Quiet green cue with a plain-text state | “Match confirmed” |
| Selection | A visible outline or surface tint plus checked checkbox | 6 rows selected |
| Routine metadata | Neutral text and divider | Quantity, source and date |

Keep the meanings stable across the page. Avoid coloring entire workflow tabs or rows with saturated fills; a small active marker, text color, or subtle tint can distinguish state without making the page look like a dashboard of competing cards. Do not assign a semantic color to a source name such as eBay or Amazon unless the brand color is genuinely helpful to recognition.

Color must never be the only way to distinguish status, selection or an error. Pair it with words, checkmarks, borders or icons. Check ordinary text at 4.5:1 contrast and large text at 3:1; check state boundaries and informative icons at 3:1 against adjacent colors. Use actual computed colors from the app theme when validating. [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [W3C non-text contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast)

### Icon system

Keep one icon family and consistent size/stroke. Lucide is already used in this project, so prefer its existing icons over mixing in another visual style.

| Task | Lucide icon idea | Treatment |
| --- | --- | --- |
| Search | `Search` | Decorative icon inside the labeled search field |
| Open filters | `SlidersHorizontal` or `ListFilter` | Button labeled “Filters”; show active count in text |
| Sort | `ArrowUpDown` | Pair with the current sort label, such as “Price: low to high” |
| Table or card view | `Rows3` / `LayoutGrid` | Use a labeled segmented control, not two unlabeled icons |
| More row or stage actions | `MoreHorizontal` | Icon-only menu trigger with a specific accessible name |
| Add/remove a filter or tag | `Plus` / `X` | Keep the chip text visible; label each remove control with the filter/tag name |
| Remove item | `Trash2` | Use a tooltip and accessible name; keep confirmation text explicit |
| Retry or refresh | `RefreshCw` | Tooltip and accessible name should identify what is refreshed |
| Needs attention / confirmed | `AlertTriangle` / `CircleCheck` | Pair with visible status text |
| Export / upload | `Download` / `Upload` | Keep the action label and scope visible |

Icons reduce visual weight only when the action is already familiar and the target is unambiguous. Keep visible text for consequential actions like queueing, exporting, delisting, changing a match or moving a batch between stages. Put the accessible name on the button, hide decorative icon SVGs from assistive technology, provide a tooltip for icon-only buttons, and keep the control usable by keyboard. The tooltip adds convenience; it cannot be the only place where scope or consequences are explained. [Lucide accessibility](https://lucide.dev/guide/advanced/accessibility), [Atlassian icon usage](https://atlassian.design/components/icon/usage), [Atlassian tooltip usage](https://atlassian.design/components/tooltip/usage)

### Arrangement recommendations for Manage

1. **Top row:** “Manage items” at left, “Upload items” as the single page-level primary action at right.
2. **Stage navigation:** one low-height row of Draft, Reviewed, Ready and Live with counts. Use an underline or small dot for the active stage, not four independent panels.
3. **Collection controls:** search first; Filters and Display next; Sort either in this row or on the relevant table header. When selected rows exist, replace the normal collection controls with the selection action bar, as Shopify and Carbon do.
4. **Filter state:** put active chips immediately below search so the user can see why results are narrowed. Let the filter panel contain the long tail of options.
5. **List heading:** show stage name, result count and the stage’s primary action on one line. Put lookup progress in a slim status row below only when it matters.
6. **Items:** use compact aligned rows by default, with title and attention state on the left and price/quantity on the right. Let the user switch to visual cards for image-heavy browsing.
7. **Bulk action bar:** keep selected count and the next stage action visible, with secondary actions in one menu. Show the exact scope in every bulk label.

This hierarchy gives the user a stable scan path from “where am I?” to “what items are here?” to “what can I do next?” without surrounding each piece with another container.

### Icon and color checks before implementation

- Run a quick grayscale review: selected stage, warning, confirmation and selection should remain distinguishable by shape, label or border.
- Test statuses with common color-vision simulations and on both light and dark theme surfaces if supported.
- Check icon-only controls at the actual rendered size, contrast and hit-target size. Decorative glyph size does not determine the clickable area.
- Ask the intended user what each icon does before showing its tooltip. If they cannot identify a high-frequency action, keep a visible word next to it.
- Use real item data to check long labels, missing values, many active filters and several simultaneous attention states. Dense pages need consistent alignment more than extra color.

## Review tasks for the intended user

Ask the user to:

1. Find a specific listing and change its price, then return to the same place in the list.
2. Review a run of draft items, defer one and return to it later.
3. Select several items with uncertain matches and explain what a bulk action will affect before applying it.
4. Find all items with a chosen tag, remove that filter and return to the full list.
5. Export a subset and identify whether the result is a file, guided workflow or external publication.
6. Resume after an interruption and locate the next unfinished item.

Observe hesitation, wrong-scope actions, unnecessary opening/closing of menus, backtracking and loss of place. Ask which information they want always visible. Treat completion time as one signal alongside confidence, recovery and error rate.
