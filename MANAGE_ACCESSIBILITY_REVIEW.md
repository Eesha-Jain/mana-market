# Manage Items accessibility and usability review

## Summary

The strongest improvement is to make the inventory and the next useful action the center of the page. Keep background administration available on demand. The current page exposes several different scopes at once, including the active tab, the entire inventory, selected items and filtered results. That makes it difficult to predict what a button will affect.

This is a code-based review of the current working tree, including its uncommitted changes. It is not a completed visual, screen-reader or WCAG conformance audit. The severity ratings below are design judgments to validate with the intended user.

## Research and design principles

- W3C's [Making Content Usable](https://www.w3.org/TR/coga-usable/) recommends clear purpose, predictable navigation, help with focus, recovery and reduced dependence on memory. It is supplemental guidance beyond WCAG conformance.
- W3C's [Support Simplification](https://www.w3.org/WAI/WCAG2/supplemental/patterns/o8p03-complexity/) and [Use Clear Visible Labels](https://www.w3.org/WAI/WCAG2/supplemental/patterns/o4p06-clear-labels/) support hiding nonessential features and using meaningful labels.
- W3C's [cognitive accessibility overview](https://www.w3.org/WAI/people-use-web/abilities-barriers/cognitive/) emphasizes different needs and the difficulty of resuming interrupted tasks. ADHD does not imply one universal interface preference.
- An [exploratory study of mobile streaming apps for adults with ADHD](https://www.jacces.org/index.php/jacces/article/view/752) reports barriers involving irrelevant content, nested layouts and navigation. Its context differs from inventory management, so treat the findings as design hypotheses.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) provides testable requirements. The supplied article is a useful introduction, but its criteria list is not a substitute for the standard. For example, 3.3.6 is AAA, while 2.4.7 is AA. Passing an automated scan cannot establish cognitive usability.

## Findings in the current code

| Priority | Evidence | Risk and recommendation |
| --- | --- | --- |
| P0 | `manage/page.tsx:859–869`, `ManageLookupToolbar.tsx`, `LookupProgressPanel.tsx:52–125` | Lookup controls and recent results can occupy prominent space even when the user is reviewing or listing. Replace the toolbar and expanded panel with one compact background lookup status entry. Open details on request. Show a clear warning when paused or failed. Put retry selected in selection actions, retry failed in details and lookup all in an explicitly scoped advanced action. Preserve background processing. |
| P0 | `page.tsx:405–431, 965–1064` | Queue priced drafts affects all priced drafts, while Move to Reviewed affects selected drafts. Queue all reviewed and Queue selected are equally visible. Make scope explicit in the action label and confirmation or undo. Show selection actions only after selection. Make the common next step primary and keep whole-tab actions in a secondary menu. |
| P0 | `page.tsx:565–613, 730, 1069–1134` | Ready shows marketplace checkboxes, CSV export and direct listing together. Without selection, export and listing target all ready items. Present a single choice of export method, then a labeled review step showing item count and destination. Distinguish guided helpers from direct publishing and CSV. Preserve existing capabilities. |
| P1 | `ManageFilters.tsx:31–64`, `TagFilter.tsx`, `page.tsx:1137–1218` | Search, attention, view mode, tag chips and Live filters compete for attention. Keep search visible, put tag and view preferences in a compact filters/display area, and show active filters with a clear reset. Keep Live subfilters close to the list. Avoid hiding an active filter. |
| P1 | `InventoryTable.tsx`, `InventoryCardGrid.tsx`, `useInventoryViewMode.ts` | Default cards show five items per page while tables show fifty. Cards include a Remove action and lookup/platform badges, and tables repeat workflow status already implied by the tab. Try compact rows with title, price, quantity and an exception label. Make image/detail view optional. Keep item opening keyboard accessible with a real button or link. Put removal in a labeled item menu or detail view. |
| P1 | `DraftReviewQueue.tsx:19–48, 70–128` | One-item review and undo are useful, but six field buttons all open the same editor. Replace them with one Edit details action and make price, condition and the reason for attention prominent. Keep Later and Save & next visible. Deferred IDs live only in component state, so explain that they remain in Drafts and provide a way to revisit them. Never require swiping or shortcuts. |
| P1 | `UserItemModal.tsx:533–590, 594–775`, `ItemModalShell.tsx:250–345` | The editor exposes listing text, matching, pricing, images and tags together. Start with the fields needed for the current task. Expand optional description, image, pricing source and tags on demand. Keep match uncertainty and required fields visible. Save & mark Reviewed depends on a positive price, while the helper calls any positive price confirmed. Verify whether imported or generated prices count as explicit user confirmation. |
| P1 | `page.tsx:1173–1217` | Live puts refresh, return, remove sold, delist elsewhere and delete selected in one toolbar. Separate selection actions from inventory-wide maintenance. Put maintenance in a labeled menu with explicit scope and confirmation for irreversible actions. |
| P2 | `useManageViewState.ts:37–47`, `useManageSelection.tsx:26–31` | Search updates the URL on each change; filter and sort changes clear selection. Debounce URL updates while keeping local search immediate, and explain selection clearing. Preserve tab, filters and position on return where safe. Tag filter is not currently represented in the URL. |
| P2 | `LookupProgressPanel.tsx:27–50, 88–95`, `DraftReviewQueue.tsx:50–68` | Polling updates progress and the review queue installs global keyboard shortcuts. Announce meaningful changes sparingly, keep rows stable while editing, and disable review shortcuts when a dialog is open. Test shortcuts with focus inside nested dialogs and after all items are deferred. |

## Proposed page

    Manage items                                      Upload items
    Draft (12)    Reviewed (4)    Ready (3)    Live (28)

    Search items…                         Filters    Display
    Background lookups: 3 running                         Details

    Drafts · 12 items                         Review drafts
    [ ] Item title                  $12.00    Qty 1    Needs price
    [ ] Item title                   $8.00    Qty 2
    [ ] Item title                  $15.00    Qty 1    Choose match

The lookup line appears only when there is active work or a problem. Selecting rows reveals a contextual bar with the selected count, the appropriate next action, and More actions. Provide Clear selection and an explicit offer to select all matching results. Keep the bar reachable without obscuring focused controls.

### Task behavior

1. **Review drafts** opens one item at a time with its image, original input when relevant, match, price and condition. Show why saving or reviewing is blocked near the action. Save & next advances predictably. Later leaves the draft available for another pass. Provide undo and an exit that retains saved progress.
2. **Reviewed** offers Queue for export with an explicit count and scope. If nothing is selected, label the action Queue all reviewed. Consider whether Reviewed is a useful checkpoint or an extra step; validate before removing it.
3. **Ready** offers Export or list. The next step chooses CSV or a marketplace, explains whether publishing happens immediately or requires external completion, and shows the affected count before committing. Preserve the selected destinations when returning.
4. **Live** defaults to browsing and status. Show refresh and sold-item maintenance in a secondary menu. Keep sold entries distinct and explain any cross-platform delisting.
5. **Errors** retain input and selection, identify failed items and offer retry. For partial batch success, show successful and failed counts with a way to inspect failures. Avoid success messages before persistence is confirmed.

## Accessibility verification

Check semantic headings, explicit labels and relationships (1.3.1, 2.4.6, 3.3.2), keyboard operation and focus visibility (2.1.1, 2.4.7), focus not obscured (2.4.11), status announcements (4.1.3), contrast (1.4.3 and 1.4.11), reflow at 320 CSS pixels (1.4.10), and target size (2.5.8, including exceptions). Check modal focus return, nested dialogs, Escape, unsaved edits and keyboard access to item details. Test reduced motion and stop unnecessary animation. Verify tab panel relationships and pressed states for filter toggles. These are checks to perform, not confirmed failures.

## Implementation sequence

1. Consolidate lookup status and move maintenance into a disclosure. Keep existing queue behavior and error recovery.
2. Make action scope explicit and render selection actions only when selected. Add tests for filtered, paginated and whole-inventory operations.
3. Simplify the list and review editor. Preserve an optional detailed view and restore focus after actions.
4. Separate export method selection from publishing confirmation. Test mixed platform outcomes and failed requests.
5. Run keyboard, zoom, narrow-screen and screen-reader checks, then test with the intended user.

## Usability session

Ask the intended user to find an item, resolve an ambiguous match, review several drafts, resume after an interruption, export a subset and recover from a failed lookup. Observe hesitation, wrong-scope actions, backtracking and whether they can explain what happens next. Ask which information they want always visible. Compare completion and errors before and after changes without treating speed as the only measure. Use realistic inventory and allow breaks.

## Editing listings as a core workflow

Editing deserves a direct entry point from every stage. A user may arrive specifically to correct a price, fix a title or change a condition, without wanting to run the review queue. Keep the item title or an explicit Edit action keyboard accessible in the list. Do not make the user discover editing through a generic clickable row.

### Current friction

- `InventoryTable.tsx` uses a clickable table row without a keyboard-operable item opener. `InventoryCardGrid.tsx` makes the entire card a button containing a checkbox and a Remove button. Use a real title button or link with independent selection and menu controls.
- `UserItemModal.tsx:594–775` opens a split editor with image controls, original input, listing text, matching, pricing and tags. `ItemModalShell.tsx:250–345` renders the full form together. Finding a single price field requires navigating unrelated controls.
- `ProductMatchInsight.tsx` shows search and lookup controls even for a successful match. `UserItemModal.tsx:510–519` adds separate refresh controls for image, title and description. Put search and refresh under clearly labeled change controls when a match is healthy. Surface errors and ambiguous matches immediately.
- `UserItemModal.tsx:533–590` blocks saving without a title or condition, and can mark a draft Reviewed on save with a positive price. Explain the resulting status near the save button. Separate saving work in progress from marking it reviewed.
- `UserItemModal.tsx:282–311, 349–359` uses arrow keys for navigation and asks to discard dirty edits before switching. Scope keyboard shortcuts to the active editor and avoid intercepting keys in controls or nested dialogs. Offer Save & next, Discard & next and Stay when navigating with changes.
- `manage/page.tsx:493–510, 522–555` locks Ready and certain live listings, and changing status is part of unlocking. Explain the effect before changing status. A live listing may require marketplace changes outside the app, so never imply a local edit updates the external listing.
- `UserItemModal.tsx:384–420` applies a matched product through a separate persistence action. Field refresh and match replacement have different save behavior. Make immediate changes explicit or stage them until Save. Ensure closing the editor accurately describes what was already saved.

### Proposed editor

    Edit listing                                    Close
    Item name                       Draft · Item 3 of 12

    Price  [$12.00]     Condition [Near mint]    Quantity [1]
    Match  Product name · Matched              Change match
    Title  [Listing title                         ]

    Description                         Expand
    Images                              Expand
    Pricing options                     Expand
    Tags                                Expand

    Previous         Save changes         Save & next

Keep the current image visible as a small reference when useful for identification. Place it next to the match and offer image editing on demand. The exact order of price and title should be tested with the intended user. Show required fields and missing matches in context. Keep expanded sections open while editing the same item.

### Editing behavior

1. **Quick correction** opens the relevant field from the list, with the item name and current value visible. Save returns to the same list position and briefly confirms the change.
2. **Full edit** exposes title, price, condition and quantity. Description, images, pricing methods and tags remain accessible in labeled sections. Keep warnings and active changes visible even when sections are collapsed.
3. **Review sequence** provides Save & next and Later. Show progress and preserve the current item when background results change. If saving moves an item out of the current filter, choose the next item from a stable review sequence and explain completion.
4. **Ready or live item** opens in view mode with a clear action such as Move to Reviewed to edit. Explain what changes locally, what remains live externally and what needs republishing. Retain platform locking rules.
5. **Unsaved changes** are protected on close, navigation and refresh. Save only after validation, keep the form open on failure and restore focus to the originating control. If tags or match changes save immediately, label them accordingly and include them in the status explanation.

### Editing acceptance checks

- Change only a price using keyboard or touch, save, and return to the same item in the list.
- Resolve an ambiguous match without losing a manually entered title or price.
- Navigate to the next item with unsaved changes and choose each recovery option.
- Simulate a failed save and a background lookup completing during editing. Verify that input is retained and no false success appears.
- Edit a Ready item and inspect the resulting status. Verify the explanation for a live listing and any external action required.
- Test at narrow widths and 200% zoom, with keyboard focus visible and dialog focus returned on close.

## Product goal and high-volume review

Preparing 200 listings efficiently is a central product goal. Optimize the entire batch journey, including corrections, price comparisons and unfinished work. Keep evidence and editing within reach.

### Batch review

- Offer Review next from Draft, with a count of items needing decisions. Separate uncertain matches and missing fields from items ready for a quick check. Define readiness using required fields and match state.
- Show the current item, price, condition, quantity, match and reason for attention. Provide Save & next, Later, Previous and Undo. Keep shortcuts discoverable and scoped to the active review.
- Offer an optional compact multi-row review for confident items. Allow applying a chosen condition or pricing rule to an explicitly identified selection. Preview the affected count and exceptions before applying changes.
- Keep a stable review sequence as items move to Reviewed. Show completed, remaining and deferred counts, with a way to revisit deferred items. Preserve progress across sessions and resume at the next unfinished item.
- Avoid approving uncertain matches automatically. Show a completion summary with failures and a route back to them.
- Existing DraftReviewQueue already offers one-item review, Later and undo. Its deferrals are component-local and its global shortcuts need dialog scoping. The review card repeats the same editor entry for each field.

### Market comparison and existing listings

Keep a small price comparison visible in the editor and review queue. Let the user expand it without leaving the item. An illustrative example follows.

    Your price     $12.00         Active eBay median     $13.50
    Difference     $1.50 below median
    18 comparable asking prices · $11–$16      View comparisons

Show source, price type, sample size, range, retrieval time when available and whether shipping is included. Label active asking prices separately from verified sold prices and catalog prices. Show unavailable or stale data honestly.

- Provide a comparison panel with available individual listings, title, image, condition, unit or pack size, price, shipping when known and a source link. Distinguish exact matches from uncertain comparisons.
- Offer Use median and Set my price, with the resulting price visible before saving. Put percentage rules and source preferences in expandable controls. Never silently overwrite a manual price.
- Make the user's existing inventory listings discoverable by title or identifier. Show possible duplicates with price, quantity and workflow status, and offer opening the existing item. Keep duplicate inventory separate from external marketplace comparisons. Do not merge automatically.
- ProductMatchInsight already displays a market value and external links. MarketPriceSourceFields supports selecting sources. The eBay comparison code computes a median and range from active fixed-price new listings and exposes a search URL. Candidate results include some titles, images, URLs and prices, but do not establish a persisted, fully verified comparison dataset. Check availability and retention before promising individual comparisons. Validate condition, unit and exact product matching.
- Reuse cached evidence where appropriate and fetch on demand. Distinguish loading, no comparable results and provider failure. Avoid launching a lookup for every visible row during scrolling.

## Card and table views

Both views should share filters, selection, sorting, item opening and batch actions. Preserve position and filters when switching views where practical.

### Card view

Use a compact visual card for identifying products quickly. Give image, title, price and condition consistent positions. Show one meaningful status such as Choose match or Set price, plus quantity. Use text and an icon for status, with color as a secondary cue. Put identifiers, timestamps and extra tags in a details area.

Make Edit listing the clear action and selection a separate checkbox. Move Remove into a labeled menu or the editor. Reserve consistent image space with a calm placeholder. Avoid decorative animation and keep card dimensions predictable. Test whether images aid identification enough to justify the space.

### Table view

The current table has sortable title, price, quantity and updated columns, plus UPC, tags, status, lookup and platforms. Workflow status often duplicates the active tab. Default to title, price, quantity and a concise attention reason, with optional columns for UPC, tags, platform, updated time and market comparison.

- Keep search prominent. Support title, UPC, SKU and reference ID as today. Provide a clear search control and active filter summary.
- Offer filters for attention reason, tag, workflow stage, live status and price range where useful. Show result counts and distinguish empty inventory from no matches.
- Make sort direction visible and expose an accessible sort control on small screens. Consider sorting by price difference when comparable data exists. Keep missing values distinct from zero.
- Use real buttons or links for item opening and accessible checkboxes for selection. Offer inline price or quantity editing with explicit save/cancel and validation, while keeping full editing available.
- Keep headers visible during scrolling where feasible. On narrow screens prioritize key columns or offer the compact card view. Test horizontal scrolling, focus visibility and zoom.
- Cards currently paginate at five items and tables at fifty. Test larger card pages or incremental loading and stable selection across pages. Show whether selection covers the page or all matching items.

## Upload flow

The upload page has single, bulk, CSV and photo modes. CSV offers import as drafts or review each, with mapping and a 12-row preview. Photo scanning has capture controls and batch progress. Bulk entry also supports importing drafts. Retain these paths.

1. **Choose a source** using plain labels such as Paste a list, Import spreadsheet, Scan photos and Add one item. Present common paths prominently and consider remembering the last choice.
2. **Enter or upload** with a clear example near the input. Keep file selection available alongside drag and drop. Preserve input when switching modes or returning from review.
3. **Preview** the item count, detected columns, missing fields and a few rows. Let users inspect all rows and fix mapping errors. Show Import as drafts as the primary action for large batches, with Review now as an alternative.
4. **Import and look up** in the background where supported. Show saved count, remaining work and a link to Manage with the relevant batch filter if available. Explain what the worker can actually continue doing.
5. **Review exceptions** in Manage. Preserve original input for comparison, show failed rows with reasons and retry options, and avoid requiring a full restart after partial failure.
6. **Photos** keep capture target and queue progress clear. Provide retake, remove and finish actions without competing with the primary capture action. Explain what is saved before leaving a scan.

The upload page already retains hidden tab panels and warns before leaving active photo work. Validate that each mode preserves input and that leaving or reloading does not lose imported work. Avoid hiding pending operations without an accessible status indicator.

## Suggested delivery order

1. Establish stable batch review and clear selection scope, including saved progress and recovery.
2. Make market evidence and existing inventory easy to inspect during review and editing. Verify available data before designing detailed comparisons.
3. Improve table search, filters, sorting and quick editing. Refine cards using the same data and actions.
4. Simplify upload around source, preview, import and handoff to review.
5. Test with a realistic 200-item batch containing duplicates, missing prices, ambiguous matches and failed lookups. Measure completion, corrections, backtracking and lost work alongside time. Include an interruption and resume task.
