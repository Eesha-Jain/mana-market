# Manage item editor brainstorm

## Direction

Make the editor feel like one focused workspace. Use the product image and market evidence to help identify and evaluate the item. Keep the listing fields easy to scan and edit. Let spacing, alignment and a few quiet dividers establish structure instead of placing every group in a bordered card.

This is a design proposal. No interface changes are included in this file.

## Desktop concept

```text
┌──────────────────────────────────────────────────────────────────────┐
│ ‹ Previous     Item 5 of 213     Draft · Needs condition        ×   │
├──────────────────────────────┬───────────────────────────────────────┤
│                              │ Listing title                   [↻]  │
│       Product image          │ [Kamigawa: The Manga…               ] │
│       large and visible      │                                       │
│                              │ Price              Condition          │
│  [−] [selected image] [+]    │ [$ 14.00          ][ Select…       ]  │
│                              │ Quantity                             │
│ Original input   [sheet icon]│ [ 1 ]                                │
│                              │                                       │
│ Market comparison            │ Description                   Expand │
│ $14.00 yours · $12.50 market │                                       │
│ 8 active eBay listings       │ Match                    Change match │
│ [View comparisons]           │ Matched product · UPC · source        │
│                              │                                       │
├──────────────────────────────┴───────────────────────────────────────┤
│ [🗑] Remove       Save as draft    Later      Save & next    Save    │
└──────────────────────────────────────────────────────────────────────┘
```

The drawing shows placement, not final wording, density or exact proportions.

## Why this structure

- Keep a real product image visible while editing. Make image changes available through a small, visible thumbnail strip and a clear add or replace action. Avoid hiding the image itself behind a disclosure.
- Give the left side a single job: help identify the product and judge its price. The image, original input and comparison evidence belong together.
- Put title, price, condition and quantity in the right-side editing area. These are the fields most likely to need a quick correction.
- Keep description, tags and less common pricing settings available without making them the first things the user sees.
- Retain the item position and workflow state in the header. Put progress next to Previous and Next so the sequence is easy to understand.
- Keep saving controls in a stable footer. State a disabled-save reason beside the action, near the field that needs attention when possible.

## Less boxy visual treatment

- Use a shared page surface for the editor body and avoid a separate framed panel around each section.
- Use whitespace and alignment to separate the image, comparison and form.
- Use a thin divider between the context and editing columns on wide screens. Remove it when the layout stacks.
- Use a light tint only for the active warning or current decision. Keep ordinary sections on the main surface.
- Use compact section headings and consistent label placement. Avoid uppercase headings that compete with product details.
- Reserve large rounded cards for meaningful groups such as a batch summary. Use quieter separators for the fields within one item.
- Keep image and form edges aligned. Avoid a large empty area when one side has less content.

## Images

Show the selected image at a useful size without requiring an extra click. When multiple images exist, show small selectable thumbnails next to or just below it. Make the selected thumbnail obvious with a border and text or icon state, not color alone.

The image area should support:

- Select another candidate image.
- Upload an image.
- Remove an image from the listing.
- Reorder images when multiple images are selected.

Use visible labels for Add image and Change image. Keep provider attribution in the image picker if it helps the user choose. If there is no image, show a clear empty area with Add image and the existing product name.

## Market comparisons

Keep a short summary visible, then let the user open the full comparison list.

```text
Your price   $14.00
Market       $12.50 · eBay active listings
Difference   $1.50 above
8 comparable listings · $10–$16
View comparisons
```

The exact sample count and range must come from available data. Label active asking prices, sold prices and catalog prices distinctly. If the app cannot verify shipping or condition, say so in the expanded comparison. Avoid presenting a single computed market number as certain when the matches are mixed.

Possible quick price actions:

- Use this price
- Use market price
- Set my price

The user should see the new value in the price field before saving. Do not silently replace a manual price when a match changes.

## Original input

The source row is useful for checking a title or identifier, but it does not need to occupy permanent space. Replace the large Original Input disclosure with a small icon button near the image or product identity.

Suggested control:

```text
[spreadsheet icon] View imported row
```

If the visual design needs the shorter icon-only shape, keep the accessible name **View original spreadsheet row** and provide a visible tooltip on hover or focus. The icon should be decorative to assistive technology because the button supplies its name. On activation, show the saved source, exact row text, parsed name, SKU and UPC in a small side panel or anchored popover. Do not launch a new lookup or modify the listing from this control.

For manually entered or photo-scanned items, use the same control pattern with a source-appropriate name such as View original entry or View scanned text.

## Icon use

Icons can shorten repeated controls when the action is familiar and the control remains understandable.

| Action | Suggested icon | Label treatment |
| --- | --- | --- |
| Remove this item | Trash can | Icon button with accessible name “Remove item” and a tooltip. Keep confirmation copy explicit. |
| View imported row | Spreadsheet or file-text | “View original spreadsheet row” as accessible name. A short tooltip can say “Original row”. |
| Add image | Image plus | Text label “Add image” beside the icon. |
| Change match | Search or arrows-left-right | Keep “Change match” visible because the action affects product identity. |
| Previous or next item | Chevron left or right | Accessible names “Previous item” and “Next item”. Keep a nearby item count. |
| Close editor | X | Accessible name “Close editor”. |
| Refresh match details | Refresh | Label the specific field or match being refreshed. Avoid several unexplained refresh icons. |

Avoid icon-only controls for actions where the result is not obvious, such as listing externally, applying a price rule or changing workflow state. Those need text and a clear scope. Do not use an icon as the only indicator that an item needs attention.

## Narrow screen

Stack the same content in this order:

1. Item name, status and item position.
2. Visible product image with the thumbnail strip.
3. Original input button and a compact market summary.
4. Title, price, condition and quantity.
5. Match and expandable details.
6. Sticky save footer.

Keep the image area shallow enough that the first editable fields remain reachable without excessive scrolling. The image should stay visible in the content flow rather than in a separate dropdown. Use a full-width comparison list when expanded.

## Interaction details to decide

- Should the full comparison be an inline expansion or a side panel on desktop?
- Should the image column stay fixed while the form scrolls, or should both columns scroll together? A sticky image can help identification but may reduce usable space.
- Does Save & next save the current item and move to the next item in the review queue, or to the next item in the current filtered list? Show the chosen scope in the interface.
- After saving, should the editor remain open with a confirmation, or close and return to the inventory? Keep behavior consistent for quick edits.
- Should the original input appear automatically when the match is uncertain? It can still be one click away in all other cases.

## First prototype to compare

Make two lightweight variants using the same fields and data:

**A. Evidence column** with a visible image, source row button and market comparison on the left. Editable fields on the right.

**B. Top image band** with a compact image and thumbnails across the top. Full-width editable fields and comparison below.

Use a short task with the intended user: confirm the product, compare the current price, change the price and condition, then move to the next listing. Ask which version makes it easiest to stay oriented and spot the next action. Watch for missed controls, backtracking and loss of place, not only completion time.
