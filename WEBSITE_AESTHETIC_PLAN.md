# Mana Market website styling plan

## Goal

Carry the landing page's warm packaging aesthetic throughout Mana Market. Use cream surfaces, kraft-paper tones, walnut accents, Cinzel branding, light body typography, and the pointed wooden buttons as the visual reference. Keep the inventory, listing, authentication, and marketplace workflows intact.

This is an implementation plan. It does not change the application.

## Current reference

The landing page lives in `src/components/ui/PackagingHero.tsx` and `PackagingHero.css`. Its visual details include

- A cream grid background, warm brown title, gold accents, and a kraft-colored floor.
- Cinzel for MANA MARKET, with decorative Cinzel for the M and final A in MANA. The navbar uses the same lettering and flips the M.
- A brown navigation bar with the logo, one-line wordmark, and right-aligned Marketplace link.
- Wooden, pointed-end Start Trading and Log In links. Their grain comes from `public/wood-grain.svg`.
- A conveyor animation, responsive alternatives, shipping stack, and reduced-motion behavior.

The rest of the site already uses some gold accents and Cinzel headings. However, `src/app/globals.css` still defines mostly dark surfaces, `src/index.css` contains many shared component styles, and route styles include hard-coded dark backgrounds. Several controls use rounded gold buttons and shadows. These differences need a coordinated update.

## Design direction

Use the landing page as the reference for the entire site. Apply its visual language to workspaces with quieter surfaces so dense data remains easy to read.

| Element | Proposed treatment |
| --- | --- |
| Page background | Warm cream, using the landing grid at very low contrast. Keep texture behind content. |
| Panels and cards | Slightly lighter paper surfaces with thin warm borders, restrained corner radii, and a subtle edge highlight. |
| Navigation | Shared brown gradient, gold wordmark, existing logo, and warm hover and active states. |
| Titles | Cinzel for page headings and selected section headings. Reserve decorative Cinzel for the brand M and A. |
| Body | Existing system font at a lighter weight, with normal weight available for labels and dense data. |
| Primary actions | Wooden pointed ends with dark, bold text. Reuse the grain and bevel from the landing links. |
| Secondary actions | Quiet cream or outlined warm-brown controls. Use the pointed shape where labels fit. |
| Inputs | Plain warm-white fields with visible borders, clear labels, and strong focus indicators. |
| Status | Keep distinct success, warning, and error colors with text or icons. Never rely on color alone. |

Suggested starting tokens for review

| Token | Starting value | Use |
| --- | --- | --- |
| `--paper` | `#f7f0e4` | Main background |
| `--paper-raised` | `#fff8eb` | Cards, dialogs, fields |
| `--paper-muted` | `#e7d3ae` | Alternate surfaces and selected rows |
| `--kraft` | `#d5bc94` | Dividers and restrained accents |
| `--wood-dark` | `#392719` | Navigation and dark text accents |
| `--wood` | `#76502b` | Navigation gradient end |
| `--brand-brown` | `#986429` | Headings and brand details |
| `--gold` | `#e9b96f` | Highlights and wood buttons |
| `--ink` | `#3f372e` | Body text |
| `--ink-muted` | `#665747` | Supporting text |
| `--line` | `#cbb596` | Borders |
| `--focus` | `#69431e` | Keyboard focus on light surfaces |

Treat these as starting values. Check contrast for text, controls, and every interactive state before adopting them. Use a lighter focus ring on dark surfaces.

## 1. Establish shared styling

1. Define semantic tokens in `src/app/globals.css` for backgrounds, surfaces, text, borders, actions, focus, and status. Map existing variables such as `--bg`, `--surface`, `--text`, and `--border` during migration so existing components stay legible.
2. Audit hard-coded colors in `src/index.css` and route styles. Replace dark field backgrounds, table headers, glows, and shadows with the appropriate tokens. Avoid a blanket color inversion.
3. Keep the font setup in `src/app/layout.tsx`. Set the body weight to a readable light value and use stronger weights for buttons, labels, table headers, and prices. Preserve monospace for codes and CSV data.
4. Extract the wood button treatment from `PackagingHero.css` into shared styles. Use `public/wood-grain.svg`, the pointed-end clip path, and the bevel. Define primary, secondary, disabled, hover, active, and focus-visible states.
5. Keep large or variable-width actions usable. Give long labels sufficient padding, allow wrapping where appropriate, and use a rectangular variant for dense toolbars and form controls. Do not clip text or focus indicators. A visible outer focus wrapper can sit outside the clipped button.
6. Standardize panels, form controls, tabs, chips, badges, alerts, spinners, and empty states. Reuse existing classes where practical and introduce variants only when their behavior differs.
7. Review the existing `--blue` token, which currently points to a gold tone. Separate brand accents from semantic status colors so information and warnings remain distinguishable.

## 2. Shared navigation and layout

- Update `src/components/layout/Navbar.tsx`, `BrandLogo.tsx`, `BrandWordmark.tsx`, and navbar rules in `src/index.css` and `PackagingHero.css` to use one shared visual treatment. Keep the logo, one-line Cinzel wordmark, decorative letters, and flipped M.
- Keep the current destinations and authenticated navigation. Preserve Manage, Upload, Settings, draft counts, lookup status, sign-out, and the public Marketplace and Log In links where they currently appear.
- Use the same navigation height and spacing in public and authenticated layouts. Ensure mobile menu expansion, Escape dismissal, focus, and link selection still work.
- Retain `src/app/(app)/layout.tsx` protection and `SearchProcessor`. Keep `src/app/(public)/layout.tsx` separate where needed. Styling must not change route access or redirects.
- Set sensible workspace widths and gutters. Keep tables and review screens wide enough for their data. Use the landing's grid sparingly around the page edges.

## 3. Public pages

| Page | Visual changes | Behavior to preserve |
| --- | --- | --- |
| `/` in `src/app/(public)/page.tsx` | Keep the established landing design as the reference. Move shared styles without changing the animation. | Authentication redirect, Start Trading destination, desktop shipping stack, compact belt, smoke, sound, and reduced-motion handling. |
| `/browse` in `src/app/(public)/browse/page.tsx` | Style the existing placeholder with the shared background and layout. Design future browsing controls when functionality exists. | The page is currently a placeholder. Do not present nonfunctional search, filters, or purchase controls as working features. |
| `/login` and `/register` | Restyle auth cards, wordmarks, fields, footer links, and primary submit buttons. Use a wider wooden button for long labels. | Keep validation, loading, redirects, query parameters, and form submission behavior. |
| `/forgot-password` and `/reset-password` | Use the same auth card and field styles. Make success and error messages readable against paper surfaces. | Keep reset flows, links, error announcements, and disabled/loading states. |

## 4. Authenticated workspace

### Manage items

Files include `src/app/(app)/manage/page.tsx`, `page.css`, and `src/components/inventory/`.

- Style stage tabs, counts, search, tag filters, attention filters, and view toggles with consistent warm surfaces.
- Give table headers, rows, selection, hover, and focus distinct states. Keep numerical prices aligned and readable. Use the same treatment for inventory cards.
- Restyle bulk-action bars, platform chips, status badges, and empty states. Keep destructive actions clearly differentiated from wood-colored primary actions.
- Preserve selection, select-all matching, filtering, pagination where present, draft/reviewed/ready/live transitions, export, listing actions, and lookup status.
- Keep item modals and editing panels usable at narrow widths. Preserve tag editing and the original input panel.

### Upload items

Files include `src/app/(app)/upload/page.tsx`, `page.css`, and `src/components/upload/`.

- Apply paper panels and shared tabs to manual entry, search, CSV import, and photo scan.
- Restyle drop zones, file controls, column mapping, text areas, previews, and capture actions. Keep drop-target and drag-over states visually distinct.
- Use wood for the main action in each tab and quieter styles for secondary actions.
- Preserve import parsing, search processing, photo capture and review, draft import progress, hidden tab panels, and all file input behavior.

### Review and listing dialogs

Files include `src/components/review/`, `src/components/listings/`, `src/components/ui/Modal.tsx`, `ConfirmDialog.tsx`, and related hooks.

- Restyle modal shells, backdrops, image pickers, product matches, pricing fields, condition and quantity fields, and review progress banners.
- Keep product images on neutral backgrounds. Preserve image selection borders and clear selected states.
- Keep warning and confirmation dialogs distinct. Retain keyboard dismissal, focus management, scroll containment, and accessible dialog names.
- Preserve review drafts, ambiguous-match decisions, batch navigation, save-default prompts, validation, and confirmation behavior.

### Settings

Files include `src/app/(app)/settings/page.tsx`, `page.css`, and `src/components/settings/GuidedMarketplaceModal.tsx`.

- Restyle the two-column settings panels, icons, field cards, previews, save status, and connected marketplace rows.
- Use warm surfaces for text capitalization, pricing, photo defaults, and eBay listing defaults. Keep previews readable and labels associated with controls.
- Preserve autosave and save feedback, marketplace connection and disconnection actions, guided setup, and responsive single-column layout.

### Redirects and system states

- `/dashboard` and `/review` currently redirect to `/manage`. Leave those redirects in place.
- Update loading, error, and not-found views in `src/app/loading.tsx`, `error.tsx`, and `not-found.tsx`.
- Restyle shared toasts, spinners, skeletons, status dots, and empty states. Keep live-region announcements and retry actions.

## 5. Responsive and accessibility requirements

- Verify desktop, tablet, and narrow mobile layouts. Keep navigation links reachable through the existing menu.
- Preserve the landing's compact behavior at the current breakpoint, including the full-width conveyor and horizontal-only package movement. The shipping stack and chute remain hidden on smaller screens.
- Allow forms and action groups to wrap. Use single-column panels on narrow screens and horizontal scrolling for tables that cannot safely collapse.
- Maintain visible keyboard focus, sufficient text contrast, meaningful labels, and touch targets. Avoid decorative fonts for data entry and long text.
- Respect reduced motion. Keep workspace transitions subtle and disable nonessential animation when requested.
- Test the wood button treatment at browser zoom and with longer labels. Provide a usable focus indicator outside any clipped shape.

## 6. Implementation order

1. Capture current desktop and mobile screenshots and record baseline workflow behavior.
2. Introduce tokens and shared typography. Update shared surfaces, forms, buttons, navigation, and overlays.
3. Migrate public auth pages and verify all authentication states.
4. Migrate Manage and its table, card, modal, filter, and bulk-action components.
5. Migrate Upload, review dialogs, and Settings. Remove obsolete route-specific overrides after checking their callers.
6. Update system states and check the landing page for regressions after extracting shared styles.
7. Run `npm run typecheck`, `npm run lint`, and `npm run build`. Review failures in context and document any pre-existing issues.
8. Perform responsive and keyboard checks in a browser, then compare screenshots with the landing reference.

## 7. Regression checklist

- [ ] Public navigation, registration, login, password recovery, and reset still work.
- [ ] Protected routes and redirects behave as before.
- [ ] Upload supports manual entry, search, CSV, and photo workflows.
- [ ] Review supports edits, image selection, ambiguous matches, and batch navigation.
- [ ] Manage supports search, filters, selection, card/table views, status changes, export, and listing actions.
- [ ] Settings retain previews, persistence, and marketplace connection flows.
- [ ] Dialogs, notifications, errors, loading states, and disabled controls remain visible and accessible.
- [ ] Desktop and mobile layouts remain usable with keyboard navigation and reduced motion.
- [ ] Landing animation, package shipping, and sound still work on supported desktop layouts.

## Scope guardrails

Keep this work focused on presentation. Preserve route URLs, component state, event handlers, form field names, API calls, authentication, data models, and database behavior. Avoid changing workflow steps to fit the design. If a style requires a markup adjustment, verify semantics and behavior before and after.
