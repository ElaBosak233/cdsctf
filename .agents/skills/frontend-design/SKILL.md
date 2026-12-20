---
name: frontend-design
description: Design or modify React/Tailwind interfaces in this CdsCTF repository while preserving its warm-neutral, compact, icon-led visual system and reusable component conventions. Use for new pages, feature UI, responsive layouts, and visual refinements; do not use it for backend-only changes.
---

# CdsCTF Frontend Design

Use this skill for any user-facing work under `web/`. The product is a focused CTF platform: interfaces should feel calm, technical, dense, and dependable rather than promotional or decorative. Preserve the existing visual language before introducing new patterns.

## Source Of Truth

Read the nearby implementation before changing it. Reuse the existing primitives and conventions from:

- `web/src/styles/main.css` for tokens, fonts, light/dark values, radii, and global transitions.
- `web/src/components/ui/` for buttons, fields, cards, dialogs, badges, navigation, tables, charts, overlays, and typography.
- `web/src/components/widgets/` for CTF-specific challenge cards and challenge dialogs.
- `web/src/pages/_blocks/navbar/` and `web/src/pages/_blocks/background/` for the application shell.

Prefer `cn(...)`, Tailwind classes, CSS variables, and composition over one-off CSS. Do not replace an existing primitive with a new local implementation unless the primitive cannot express the required behavior.

## Visual Direction

- Keep the tone operational and approachable: warm off-white light mode, near-black dark mode, strong readable foreground, restrained borders, and small elevation changes.
- Use Ubuntu Sans Variable for UI text and Ubuntu Sans Mono Variable for IDs, flags, code, timestamps, points, and other machine-like values. These fonts are already imported in `main.css`.
- Treat the palette as semantic. Use `primary` for neutral emphasis, `info` for blue informational states, `success` for green positive/active states, `warning` for amber caution/frozen states, and `error` for red destructive/failure states. Prefer low-opacity tonal fills such as `bg-info/10` with `border-info/20` and `text-info`.
- Use the theme tokens (`background`, `foreground`, `card`, `popover`, `muted`, `muted-foreground`, `input`, `border`, `ring`) instead of hard-coded colors. Use arbitrary color values only when a domain object already supplies a meaningful color, such as a challenge category.
- Keep letter spacing at the browser default. Favor `text-sm` for dense controls, `text-xs` for metadata, `text-base` for compact headings, and `text-xl` or larger only for page-level emphasis.

## Geometry And Spacing

- The base radius is `0.5rem`; use `rounded-md` for controls and `rounded-lg` for standard cards. Reserve `rounded-elevated` (`1rem`) for large dialogs or feature surfaces and `rounded-badge` (`0.75rem`) for icon containers. Pills use `rounded-full` only for badges, status chips, avatars, or intentionally compact contributor tags.
- Standard controls are 40px high (`sm`), 48px high (`md`), or 44px high for large buttons. Keep icons at 16px in controls and about 20px in headings or icon containers.
- Use compact, regular spacing: `gap-2`/`gap-3` for inline controls, `gap-4`/`gap-5` for sections, and `gap-8` for separated form groups. Common page padding is `p-4`, `sm:p-6`, and `lg:p-8` or `lg:p-10`.
- Keep content in flexible columns with `min-w-0`, `min-h-0`, and scroll containers where needed. The global shell uses a 64px navbar and `--app-content-height`; do not create a second competing viewport model.
- Do not stack cards inside cards without a clear framing need. Use separators, whitespace, or a tonal surface to divide content inside an already-framed card.

## Application Shell

- The top navbar is sticky, 64px tall, border-bottomed, and translucent: `bg-card/80` with a light backdrop blur. It contains the brand, route tabs, appearance control, admin affordance, and auth/avatar actions.
- Use Lucide icons consistently. Icon-only controls must be square, have an `aria-label`, and expose a tooltip when the meaning is not obvious. Text buttons may include a leading icon through the shared `Button` `icon` prop.
- Use `PageTitle` for icon-led page and section headings. Use `compact` for sidebar titles. Keep descriptions with the title and let adjacent actions wrap on small screens.
- Omit tooltips on familiar edit and delete icons. Keep a localized accessible name that identifies the action and its target. Preserve confirmation for destructive actions.
- Active navigation is quiet but clear: a primary-tinted background (`bg-primary/10` or `bg-primary/7.5`) and `text-primary`. Avoid loud fills for ordinary navigation.
- Desktop sidebars are translucent (`bg-card/30`), lightly blurred, border-separated, and either about 16rem wide or collapsed to a 4rem icon rail. Use the existing sidebar primitives so mobile can switch to the dialog-based drawer automatically.
- The ambient background is intentionally subtle: fixed, behind content, and made from very low-opacity circles with slow 4-6 second float motion. It must never compete with text, tables, or forms.

## Component Rules

### Buttons

Use the shared `Button` and its variants:

- `solid` for the primary action in a region.
- `outline` for a secondary action that still needs a boundary.
- `tonal` for low-emphasis actions and selected pagination/navigation states.
- `ghost` for toolbar, icon, and tertiary actions.
- `link` for inline navigation.

Set `level` to `primary`, `secondary`, `info`, `success`, `warning`, or `error` rather than inventing button colors. Preserve disabled opacity and `loading` spinner behavior. Do not put long explanations inside buttons.

### Base UI `render` Composition

Use Base UI's `render` prop to replace a primitive's root element (for example, render a `Button` as a router `Link`). Do not add or use Radix-style `asChild` APIs.

- Keep `render` focused on the replacement element and its element-specific props. Put the primitive's visible content in the primitive's own `children`.
- Avoid specifying visible children both inside the `render` element and on the primitive. The replacement element's children can override the primitive's children, hiding composed content such as a button icon or label.
- Prefer `<Button render={<Link to="/path" />}>Label</Button>` over `<Button render={<Link to="/path">Label</Link>} />`.
- When wrapping `useRender`, if the component destructures `children`, explicitly include `children` in the `props` passed to `useRender`; otherwise the replacement element may render empty.
- Use Base UI's callback form of `render` only when custom prop/state composition is needed, and spread the supplied props onto the replacement element so behavior, accessibility attributes, and refs are preserved.
- Nested primitives are a valid replacement element when the outer primitive is a trigger (for example, `DialogTrigger render={<Button>Open</Button>}`); keep the trigger's interactive content inside that replacement element.

### Fields And Forms

Compose fields from `Field`, `FieldIcon`, `FieldButton`, and `TextField` where possible. The icon segment is a compact `bg-primary/20` block; the input uses `bg-input`, a subtle border, and a 2px ring with offset on focus. Use the `sm` field for dense admin/filter UI and `md` for ordinary forms.

Keep labels above controls, use `FormMessage` for validation, and show loading, disabled, success, and error states without shifting the layout. Use familiar Lucide icons for field intent (type, mail, lock, calendar, key, upload). Never rely on placeholder text as the only label.

- Use `FormLabel optional` or `Label optional` when users can leave a field blank in the current mode. Place one `OptionalMark` in the legend of an optional group. Use the shared translation and keep help text that explains the effect of leaving a value blank. Check validation and submission behavior before marking a field. A PATCH property can be omitted even when its input is required.
- Render field errors below their controls in the normal document flow. Associate rich text editors with the visible label using `aria-labelledby`.
- Use `AvatarField` for avatars, posters, icons and the site logo. Clicking the preview uploads or replaces the image directly. Only show the square error-level ghost action at the right of the label row when a custom image exists. Confirm its removal with `ConfirmDialog`. Use `reset` for a default image and name the action accordingly. Keep these immediate changes independent of the form draft.
- For each independently saved page section use `FormActions`. Keep Save disabled until data changes. Show the status and Discard only while dirty. Enable `confirmDiscard` for long text or scripts. Use `guard={false}` for creation, including the first save of a note. When several drafts survive switching tabs, set `guard` to their combined dirty state and keep the actions scoped to the active draft.
- `FormActions` provides one horizontal separator above the page actions. Use `FormFooter` directly for one-off page actions such as changing a password. Put any necessary note inside the footer and avoid a second top border. Dialog forms use `DialogFormFooter`.
- Pass normalized editable data and the record key to `useFormDraft`. Include pending tag input, omit UI keys and keep immediate operations separate. Use `field.onChange` or `shouldDirty: true` for user edits. Lock inputs during submission, commit only after success and preserve drafts across failed saves and background refreshes. Pass `conflict` to the actions and `resetKey` to CodeMirror editors.

### Cards, Badges, And Status

- A normal `Card` is a `rounded-lg border bg-card shadow-xs` surface. Add `shadow-sm` or `shadow-md` only for interaction or elevation feedback.
- When the whole card is actionable, use `Card interactive` with `render` set to a router link or native button. This provides consistent hover and keyboard focus feedback. Leave statistics, locked cards and containers with separate actions static.
- `Badge` is pill-shaped and compact. Use `solid` for strong categorical emphasis, `tonal` for low-emphasis labels, and `outline` for status combinations.
- Status chips should pair semantic text with an icon when useful. For example, disabled uses muted styling, upcoming/visibility uses info, active/ongoing uses success, and paused/frozen uses warning.
- Challenge cards use generous internal padding (`p-5`), a category badge, a restrained separator, a small stats row, and a barely visible category icon in the background. Solved and cheated markers sit in the upper-right and must remain discoverable through a tooltip.
- Avatar and image components should provide a deterministic fallback and preserve a stable aspect ratio. Use the shared `Image`/`Avatar` components instead of raw image loading logic.

### Dialogs And Overlays

Use `Dialog` and `DialogContent` from `@/components/ui/dialog`. Keep one elevated `Card` inside the popup. Give it a column layout with `min-h-0` and `overflow-hidden`. Use the default, wide or preview size. The shared popup handles viewport bounds and reduced motion.

- For reading and navigation, use `DialogHeader` with its labeled close button. A custom header needs exactly one `DialogTitle` and a `DialogCloseButton`. Keep long text in a scrollable `DialogBody`.
- For forms, keep the fields inside `DialogFormFields`, followed by one `DialogFormFooter` with `dirty` and `pending`. A wrapping form needs `flex min-h-0 flex-1 flex-col gap-5`. Supply only the primary button with a specific verb and loading state. The footer supplies Cancel. The `dirty` flag controls the header indicator. Automatic initialization must leave the draft clean.
- All entity creation flows close directly, even after input. Omit `confirmDiscard` on creation and reopen with fresh defaults. Enable `confirmDiscard` for editing existing entities. In a shared create/edit form use `confirmDiscard={isEditing}`. Keep independent tasks in separate tabs scoped to the active task.
- Route close, Cancel, Escape and backdrop clicks through the shared dialog. During submission, lock duplicate requests and dismissal. On success, the caller closes the controlled dialog. On failure, keep the draft available for retry.
- For a consequential decision, use `ConfirmDialog` with the target, consequences and an explicit action label. Its initial focus is Cancel. Provide a `trigger` when possible so focus returns on close. Let request errors reach the shared handler.
- In challenge dialogs, keep the category and title in the header. Put the Markdown description, attachments and instance controls in one scrollable region. Keep submission controls visible in the footer. Admin previews must send clicks and Enter through the same debug submission handler.

Check a narrow viewport and a short landscape viewport. Verify keyboard focus, nested popover Escape, direct dismissal during creation, discard and resume during editing, a delayed request, failed retry and translated button wrapping.

### Tables And Admin Surfaces

Admin UI is information-dense and scan-friendly. Use the shared table primitives, small text, muted metadata, and semantic badges. For wide tables, keep a stable `min-width` inside a `ScrollArea`; use a sticky header with `bg-muted/95` and `backdrop-blur-sm`, and keep action columns sticky on the right when horizontal scrolling is possible. Rows use subtle `hover:bg-muted/50`; do not use dramatic row transforms or alternating decorative colors.

Pagination, filters, and page-size controls belong in a compact footer with result counts in muted text. Empty states should occupy real table height and explain the state without a wall of copy.

### Markdown, Code, And Charts

- Render long-form challenge text through `Typography` and `MarkdownRender`. Preserve the existing prose treatment, inline code tint, line-numbered code blocks, and readable link underlines.
- Keep code, IDs, timestamps, invite tokens, and point values in the mono font with tabular numerals where alignment matters.
- Charts use the shared `ChartContainer` and theme-aware variables. Keep grids muted, labels small, tooltips compact, and colors distinguishable in both themes. Prefer responsive dimensions and do not force a fixed canvas wider than its container.

## Page Patterns

- **Public/auth pages:** center a bounded surface with generous breathing room. Login and registration use a split card on wide screens: form and validation on the left, brand/logo context on the right, with a vertical divider. Collapse cleanly to one column on small screens.
- **Landing/about pages:** keep the brand mark and product title prominent but restrained. A small staggered fade/float is acceptable; the page must remain useful and legible with reduced motion.
- **Game entrance:** use a responsive two-column composition with media/poster context on the left and markdown/attention content on the right. Keep the primary participation action visible and full-width within its column.
- **Game workspaces:** use the game navbar plus sidebar or tab navigation. Challenges are grid-based and scannable; team pages use a clear section heading, separator, field groups, and compact member cards; scoreboard pages favor readable tables and responsive charts.
- **Admin workspaces:** keep navigation persistent on desktop, switch to a horizontal scrollable nav on mobile, and prioritize tables, filters, dialogs, and optimistic status feedback over decorative panels.

## Motion And Feedback

- Global color and surface transitions are short (about 200ms). Dialogs and menus use brief fade/zoom transitions around 100-200ms. Page entrances may use 0.2-0.4s fade/translate with restrained staggering.
- Ambient floating and brand motion may be slow (about 4-6s), but it must remain subtle. Use `useReducedMotion`, `motion-safe`, or `motion-reduce` for all non-essential motion.
- Loading uses the shared circular spinner, `LoadingOverlay`, button `loading`, skeletons, or Sonner loading toasts. Keep the underlying layout stable while loading.
- Use Sonner for async success, warning, error, and progress feedback. Give long-running operations stable toast IDs so progress updates replace rather than duplicate notifications.
- Hover states should change color, opacity, shadow, or underline; avoid scale jumps that move neighboring content.

### Toast Content Hierarchy

Treat a toast as a compact two-level message, not a container for an undifferentiated sentence:

- The title answers **what happened**. Make it brief, specific, independently understandable, and easy to scan: for example, `Team size does not meet the requirements`.
- The description answers **why it happened or what the user should do next**. Use it for cause, relevant context, impact, or a recovery action: for example, `Adjust the number of members and try again.`
- Prefer a concrete business outcome over generic titles such as `Something went wrong`, `Request failed`, or `Operation failed` whenever a specific result is known.
- Do not repeat the title in the description. If there is no useful secondary information, omit the description instead of padding the toast.
- Apply the same hierarchy to every semantic type: success titles name the completed result, warning titles name the condition requiring attention, and loading titles name the operation or current phase; descriptions add only useful context or the next step.
- Keep title and description as separate i18n values when both are needed. Do not split translated sentences at runtime by punctuation or string position, because sentence boundaries and word order vary across locales.
- When presenting an API error, preserve the caller's action context only when it adds information. Use the specific translated business error as the title by default; if an action title is useful, place the specific backend reason or recovery guidance in the description.

## Responsive And Accessibility Requirements

- Design mobile first. Check narrow widths, tablet widths, and a wide desktop before considering the UI complete. Prefer wrapping, scroll areas, and stacked controls over clipped text.
- Preserve keyboard focus rings, semantic headings, form labels, button types, link semantics, and disabled behavior. Tooltips supplement but do not replace accessible names.
- Respect `prefers-reduced-motion`; no essential information may depend on animation. Ensure status is conveyed by text or icon plus color, never color alone.
- Keep all copy translation-ready through the existing i18n system. Avoid hard-coded user-facing strings when the surrounding page already uses `react-i18next`.

## Implementation Checklist

1. Inspect the nearest page and reusable component before writing markup.
2. Reuse the existing primitive and token; add a new primitive only when a repeated gap cannot be solved compositionally.
3. Implement all meaningful states: default, hover, focus, disabled, loading, empty, error, and success where applicable.
4. Verify light and dark themes, narrow and wide layouts, long translated text, and reduced motion.
5. Run the relevant checks from `web/` (`pnpm check` and/or `pnpm tsc:build`) and inspect the rendered result when the change is visual.

## Avoid

- New gradients, neon palettes, heavy glass effects, oversized marketing heroes, or decorative cards unrelated to the CTF workflow.
- Hard-coded hex colors that bypass semantic tokens, inconsistent radii, or a second icon library.
- Replacing dense operational views with large empty cards or excessive explanatory copy.
- Hiding important actions behind unfamiliar icon-only controls without labels/tooltips.
- Motion that continues to distract, shifts layout, or ignores reduced-motion preferences.
