# Pi-monitor — UI/UX Refinement Spec

**Scope:** `pi-monitor/frontend/style.css` (dashboard shipped to the Raspberry Pi, driven by `app.js`) and `src/App.tsx` (local React + Tailwind v4 preview). Both share one design system.

**Goals:** refined dashboard-grade look on desktop, fully legible on 480×320 Pi screens, complete dark/light parity, and zero breakage of `app.js` — every existing class name is preserved, only values/tokens are refined and new additive classes are introduced.

---

## 1. Design system (CSS custom properties)

All tokens live in `:root` (dark) and `:root[data-theme="light"]`. Semantic names so the same component CSS works in both themes.

### Colors

| Token | Dark | Light | Use |
|---|---|---|---|
| `--bg-page` | `#0a0b0f` | `#f8fafc` | page background |
| `--bg-card` | `#11131c` | `#ffffff` | card surface |
| `--bg-elevated` | `#181a24` | `#f1f5f9` | raised surface (inputs, pills) |
| `--bg-input` | `#0f111a` | `#ffffff` | form input background |
| `--border-color` | `#262a36` | `#cbd5e1` | default borders |
| `--border-hover` | `#374151` | `#94a3b8` | borders on hover/focus |
| `--border-focus` | `#6366f1` | `#4f46e5` | focus ring / active border |
| `--track-bg` | `#161821` | `#e2e8f0` | progress track background |
| `--text-primary` | `#e5e7eb` | `#0f172a` | headings, values |
| `--text-secondary` | `#9ca3af` | `#475569` | labels, meta |
| `--text-muted` | `#6b7280` | `#64748b` | helper text |
| `--color-good` | `#34d399` | `#15803d` | OK / online / save |
| `--color-warn` | `#fbbf24` | `#b45309` | warnings |
| `--color-crit` | `#f87171` | `#b91c1c` | critical / reboot |
| `--color-muted` | `#6b7280` | `#64748b` | disabled / empty states |
| `--series-cpu` | `#60a5fa` | `#2563eb` | chart CPU line |
| `--series-temp` | `#f59e0b` | `#b45309` | chart temp line |
| `--series-tps` | `#34d399` | `#15803d` | chart TPS line |
| `--grid-line` | `#1f2330` | `#e2e8f0` | chart grid lines |
| `--banner-bg` | `#3f1212` | `#fee2e2` | connection lost banner |
| `--banner-border` | `#7f1d1d` | `#b91c1c` | |
| `--banner-text` | `#fca5a5` | `#7f1d1d` | |

Action buttons keep their soft filled identities (restart = amber, reboot = red) using the existing `--btn-restart-*` / `--btn-reboot-*` variables, refined to the new surface tokens.

### Typography

| Token | Value |
|---|---|
| `--font-sans` | system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif |
| `--font-mono` | ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace |
| `--text-xs` | 0.75rem (12px), line-height 1.25 |
| `--text-sm` | 0.875rem (14px), line-height 1.35 |
| `--text-base` | 1rem (16px), line-height 1.5 |
| `--text-lg` | 1.125rem (18px), line-height 1.4 |
| `--text-xl` | 1.25rem (20px), line-height 1.3 |
| stat values | 1.5rem (24px) desktop / 0.875rem compact, `tabular-nums` |
| `--font-weight-medium` | 500 |
| `--font-weight-semibold` | 600 |
| `--font-weight-bold` | 700 |

### Spacing

`--space-1` 4px … `--space-8` 32px (4px base). Section gap 20px, intra-section gap 14–16px, card padding 16px (desktop), 8px (compact).

### Border radius

`--radius-sm` 6px, `--radius-md` 10px, `--radius-lg` 14px, `--radius-full` 9999px.

### Shadows

| Token | Dark | Light |
|---|---|---|
| `--shadow-xs` | `0 1px 2px 0 rgb(0 0 0 / 0.40)` | `0 1px 2px 0 rgb(0 0 0 / 0.05)` |
| `--shadow-sm` | `0 1px 3px 0 rgb(0 0 0 / 0.45), 0 1px 2px -1px rgb(0 0 0 / 0.35)` | `0 1px 3px 0 rgb(0 0 0 / 0.08)` |
| `--shadow-md` | `0 4px 6px -1px rgb(0 0 0 / 0.45), 0 2px 4px -2px rgb(0 0 0 / 0.30)` | `0 4px 6px -1px rgb(0 0 0 / 0.08)` |
| `--shadow-lg` | `0 10px 15px -3px rgb(0 0 0 / 0.50), 0 4px 6px -4px rgb(0 0 0 / 0.35)` | `0 10px 15px -3px rgb(0 0 0 / 0.06)` |
| `--shadow-glow-good` | `0 0 12px rgb(52 211 153 / 0.45)` | `0 0 10px rgb(21 128 61 / 0.25)` |
| `--shadow-glow-crit` | `0 0 12px rgb(248 113 113 / 0.45)` | `0 0 10px rgb(185 28 28 / 0.25)` |

### Motion

`--transition-fast` 150ms ease; `--transition-base` 250ms ease; theme/color transitions 250ms. Respect `prefers-reduced-motion` by cancelling all transitions/animations.

---

## 2. Layout improvements

- **Container:** `.dashboard` max-width 960px (was 880), padding 20px 16px, gap 20px.
- **Header:** `.header-bar` radius 12px, padding 14px 16px, subtle border; time/uptime meta row keeps `tabular-nums` mono; admin + theme buttons use `--radius-md`, full focus rings.
- **Grid:** 2-column stats and actions grids collapse to 1 column below 640px. Battery card spans full width. Config grid: 4 cols → 2 cols on sm, 1 col on compact.
- **Card anatomy:** every section card = `.card` (border + `--radius-lg` + padding 16px) with `.card-head` (label left, value/badge right) + optional body + optional bottom progress track.
- **480×320 compact mode:** existing `@media (max-width: 540px), (max-height: 400px)` block retained and retuned to the new token names; font sizes shrink but stay ≥12px; touch targets stay ≥44px.

---

## 3. Component refinements

### Stat cards (CPU, RAM, Disk, Temp, Battery)
- Value font 1.5rem (desktop), bold mono, `tabular-nums`, tone color applied to value **+** a matching accent: the card gets a 2px accent border-top when in warn/crit state (new classes `.stat-card--tone-warn`, `.stat-card--tone-crit`, `.stat-card--tone-good`).
- Detail line (`card-sub`) below value, muted.
- Progress track 8px high desktop (3px compact), rounded-full; fill transitions width 400ms + tone color on change.

### Minecraft card
- Online dot: 10px, `--shadow-glow-good` when online, `--shadow-glow-crit` when offline; subtle 2px breathe is optional via `animation` (respects reduced motion).
- Identity: world name `text-lg` semibold, version mono xs muted.
- Right metric stack: Online badge + Ping pill + TPS pill; each pill is `--bg-elevated` + border + mono value; ping "Test" button 44px min height, icon-only look acceptable with `aria-label`.
- TPS box becomes a stat pill: label + value, `--color-good` text when ≥19.5, tone-shifted otherwise.
- Players section: `--border-color` separator, player pills hover to `--bg-elevated` + border `--border-hover`, empty state muted italic.

### History chart
- Wrap height 128px (desktop) / 76px (compact), radius 12px, border + soft `--shadow-xs`.
- Grid lines at 25/50/75/100% using `--grid-line`, 1px, dashed feel via `stroke-dasharray` optional.
- Series lines 2.5px, round caps/joins, existing colors preserved.
- Filter pills: active = `--bg-elevated` + `--text-primary`, inactive = transparent border + `--text-muted`; hover lifts border to `--border-hover`.
- Legend: 10px swatches + labels, wrapped, gap 16px.
- Summary line under title: mono xs, peak/min stats.

### Event log
- List max-height 168px, padding 10px, radius 10px, `--bg-elevated` background + border.
- Rows: 6px gap, bottom separator `--border-color`, time mono xs muted left, severity badge (CRIT/WARN/INFO) uppercase mono with border + text tone, message `text-primary` with `break-words`.
- Badges get a 10% opacity fill variant in both themes (new `--badge-fill-good/warn/crit` optional).
- Header: title + count + Export CSV + Clear buttons (Clear is quiet/transparent).

### Actions
- Two equal buttons, radius 10px, padding 12px 18px, semibold.
- Restart (amber soft fill), reboot (red soft fill), hover darkens 10%.
- Disabled: opacity 0.55, `cursor: not-allowed`.
- Confirmation dialog: destructive confirm red, cancel quiet; backdrop `rgba(0,0,0,0.45)`.

### Config (Alert thresholds)
- Title + inline save feedback (green on save, red on error, auto-clears after ~4s suggested in JS).
- Grid: 4 inputs desktop, 2 on sm, 1 on compact; labels 11px uppercase semibold muted; inputs mono, focus ring `--border-focus` + 2px outline.
- Save = quiet filled (`--bg-elevated` hover `--bg-page`/light hover `#e2e8f0`), Reset = transparent border.
- Inputs keep `min`/`max` validation; invalid shows `--color-crit` border.

### Status bar & footer
- "Last updated" mono xs muted; status message semibold tone-colored (green OK, red error).

---

## 4. Interaction polish

- **Focus:** every interactive element gets `focus-visible` outline 2px `--border-focus`, offset 2px (WCAG AA contrast checked against both themes).
- **Hover:** cards/subtle surfaces lift 1px (`translateY(-1px)`) on hover where appropriate; buttons shift background 150ms.
- **Active:** `transform scale(0.98)` on pointer-down for buttons.
- **Disabled:** opacity 0.55, `cursor: not-allowed`, no hover.
- **Theme switch:** `transition-colors 250ms` on `html`/`body` and all surfaces (already present; keep).
- **Toasts/status:** status message appears bottom-right of footer, auto-dismiss 4s.
- **Touch:** min touch target 44px (buttons, pills, filter chips).
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` disables transitions/animations.
- **ARIA:** keep existing labels; add `aria-pressed` on toggle/filter buttons (already present in React; keep parity in vanilla).

---

## 5. Concrete CSS changes for `frontend/style.css`

Applied as a full rewrite of `pi-monitor/frontend/style.css` (all existing class names preserved so `app.js` keeps working). Key deltas:

1. **`:root` / `:root[data-theme="light"]`** — refined palette above; added `--radius-*`, `--shadow-*`, `--space-*`, `--text-size-*` (kept font sizes in rules), `--transition-*`, `--badge-fill-*`, focus-ring tokens.
2. **Base:** `html, body` gains `--shadow-xs` on light theme cards only via components; `transition` kept on color/background.
3. **Components:** `.card`, `.stat-card`, `.mc-card`, `.history-card`, `.config-card`, `.events-card` use `--radius-lg`, padding 16px, optional `--shadow-sm` on hover; `.progress-track` 8px; `.history-chart-wrap` 128px; `.actions-row` gap 14px; buttons radius 10px padding 12px 18px; config inputs focus outline `--border-focus`; event badges gain soft-fill variants; dialogs get refined padding/backdrop.
4. **Compact media query:** all overrides retuned to new tokens, font floor 0.625rem, touch targets preserved.
5. **Reduced motion block** added at end.

---

## 6. Tailwind suggestions for `src/App.tsx`

Add this `@theme` block to `src/index.css` (Tailwind v4 reads CSS custom properties directly):

```css
@theme {
  --color-bg-page: #0a0b0f;
  --color-bg-card: #11131c;
  --color-bg-elevated: #181a24;
  --color-bg-input: #0f111a;
  --color-border: #262a36;
  --color-border-hover: #374151;
  --color-border-focus: #6366f1;
  --color-track-bg: #161821;
  --color-text-primary: #e5e7eb;
  --color-text-secondary: #9ca3af;
  --color-text-muted: #6b7280;
  --color-good: #34d399;
  --color-warn: #fbbf24;
  --color-crit: #f87171;
  --color-series-cpu: #60a5fa;
  --color-series-temp: #f59e0b;
  --color-series-tps: #34d399;
  --color-grid-line: #1f2330;
  --radius-md: 10px;
  --radius-lg: 14px;
  --radius-full: 9999px;
  --shadow-xs: 0 1px 2px 0 rgb(0 0 0 / 0.40);
  --shadow-sm: 0 1px 3px 0 rgb(0 0 0 / 0.45), 0 1px 2px -1px rgb(0 0 0 / 0.35);
  --shadow-md: 0 4px 6px -1px rgb(0 0 0 / 0.45), 0 2px 4px -2px rgb(0 0 0 / 0.30);
  --shadow-lg: 0 10px 15px -3px rgb(0 0 0 / 0.50), 0 4px 6px -4px rgb(0 0 0 / 0.35);
  --shadow-glow-good: 0 0 12px rgb(52 211 153 / 0.45);
  --shadow-glow-crit: 0 0 12px rgb(248 113 113 / 0.45);
  --font-sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}
```

Plus a light-theme override in `src/index.css`:

```css
:root[data-theme="light"] {
  --color-bg-page: #f8fafc;
  --color-bg-card: #ffffff;
  --color-bg-elevated: #f1f5f9;
  --color-bg-input: #ffffff;
  --color-border: #cbd5e1;
  --color-border-hover: #94a3b8;
  --color-border-focus: #4f46e5;
  --color-track-bg: #e2e8f0;
  --color-text-primary: #0f172a;
  --color-text-secondary: #475569;
  --color-text-muted: #64748b;
  --color-good: #15803d;
  --color-warn: #b45309;
  --color-crit: #b91c1c;
  --color-series-cpu: #2563eb;
  --color-series-temp: #b45309;
  --color-series-tps: #15803d;
  --color-grid-line: #e2e8f0;
  --shadow-xs: 0 1px 2px 0 rgb(0 0 0 / 0.05);
  --shadow-sm: 0 1px 3px 0 rgb(0 0 0 / 0.08);
  --shadow-md: 0 4px 6px -1px rgb(0 0 0 / 0.08);
  --shadow-lg: 0 10px 15px -3px rgb(0 0 0 / 0.06);
  --shadow-glow-good: 0 0 10px rgb(21 128 61 / 0.25);
  --shadow-glow-crit: 0 0 10px rgb(185 28 28 / 0.25);
}
```

Tailwind then exposes `bg-bg-card`, `text-text-primary`, `border-border`, `bg-good`, `text-warn`, `shadow-md`, `rounded-lg`, etc. Light theme is activated by `data-theme="light"` on the root element (set by the existing theme toggle).

### Component-by-component class suggestions for `App.tsx`

| Section | Current approach | Suggested Tailwind replacement |
|---|---|---|
| Root page | `bg-[#111] text-slate-100` / `bg-[#f4f4f5] text-[#09090b]` | `bg-bg-page text-text-primary transition-colors duration-250` |
| Card surface var | `border-[#2a2a2a] bg-[#1a1a1a]` / light equivalents | `border-border bg-bg-card rounded-lg p-4 shadow-sm transition-colors duration-250` (define `cardSurface` once as a const) |
| Muted label | `text-slate-400` / `text-[#27272a]` | `text-text-secondary` |
| Track bg | `bg-[#262626]` / `bg-[#d4d4d8]` | `bg-track-bg` |
| Stat value tone | `percentTone(...)` helpers | Keep helpers, but map to `text-good`/`text-warn`/`text-crit`/`text-text-primary` |
| Progress bar | `percentBarTone(...)` helpers | `bg-good`/`bg-warn`/`bg-crit` via helpers |
| Header title | `text-lg font-bold tracking-tight` | `text-lg font-semibold tracking-tight text-text-primary` |
| Meta label/value | `text-xs uppercase text-[#27272a]` / mono | `text-xs font-semibold uppercase tracking-wider text-text-secondary` + mono `text-text-primary` |
| Admin/theme buttons | inline ternary border/bg/hover | `border border-border rounded-md px-2.5 py-1 text-xs font-semibold bg-bg-elevated text-text-primary hover:bg-bg-page focus-visible:outline-2 focus-visible:outline-border-focus`; unlocked: `border-good text-good bg-bg-elevated` |
| Stat cards | `flex flex-col gap-2 rounded-[10px] border p-4 py-3.5` | `flex flex-col gap-2.5 rounded-lg border p-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200`; tone border: `border-t-2 border-t-good/warn/crit` |
| Stat value | `font-mono text-xl font-bold` | `font-mono text-2xl font-bold tabular-nums` |
| Detail line | `font-mono text-xs text-secondary` | `font-mono text-xs text-text-muted` |
| Progress track | `h-1.5 rounded-full bg-track` | `h-2 rounded-full bg-track overflow-hidden` |
| Network cards | `flex items-center justify-between rounded-[10px] border p-4 py-3` | `flex items-center justify-between rounded-lg border px-4 py-3` |
| MC status dot | inline `shadow-[0_0_8px_...]` | `h-2.5 w-2.5 rounded-full bg-good shadow-[0_0_8px_rgba(...)]` → `shadow-glow-good` / `shadow-glow-crit` |
| MC name | `text-base font-semibold` | `text-lg font-semibold text-text-primary leading-tight` |
| MC pills (ping/tps) | `rounded-md border px-2.5 py-1` | `rounded-lg border px-2.5 py-1 bg-bg-elevated border-border text-text-secondary hover:bg-bg-page hover:text-text-primary` |
| Player pills | `rounded-full border px-2.5 py-0.5` | `rounded-full border px-2.5 py-0.5 bg-bg-elevated border-border text-text-xs font-mono hover:bg-bg-elevated hover:border-border-hover` |
| History wrap | `h-[110px] rounded-lg border p-...` | `h-[128px] rounded-lg border p-3 shadow-xs` |
| History grid lines | inline `stroke='#27272a'` | `stroke-grid-line` |
| History paths | inline stroke colors | `stroke-series-cpu` / `stroke-series-temp` / `stroke-series-tps` |
| Filter pills | ternary active/inactive | `border border-border rounded-md px-2.5 py-1 text-xs font-semibold text-text-secondary hover:border-border-hover`; active: `bg-bg-elevated text-text-primary` |
| Legend swatch | `inline-block h-[3px] w-2.5` | `h-[3px] w-2.5 rounded-full` + series color |
| Actions buttons | `rounded-lg border px-4 py-2.5 text-sm font-semibold` | `rounded-lg border px-4 py-3 text-sm font-semibold` + soft fills (restart: amber-900/20 text amber-700; reboot: red-900/20 text red-700), hover brighten, disabled `opacity-55 cursor-not-allowed` |
| Config inputs | `rounded-md border px-2.5 py-1.5 font-mono text-sm` | `rounded-md border px-2.5 py-1.5 font-mono text-sm bg-bg-input border-border text-text-primary focus-visible:outline-2 focus-visible:outline-border-focus focus-visible:outline-offset-1` |
| Config buttons | `rounded-md border px-3 py-1.5 text-xs font-semibold` | same shape; Save `bg-bg-elevated text-text-primary hover:bg-bg-page`; Reset `border-border text-text-muted hover:bg-bg-elevated` |
| Event log list | `max-h-[168px] rounded-lg border p-2.5 py-2` | `max-h-[168px] rounded-lg border p-2.5 py-2 bg-bg-elevated` |
| Event item | `flex items-baseline gap-2 border-b pb-1.5 text-xs` | `flex items-baseline gap-2 border-b border-border pb-1.5 text-xs last:border-b-0 last:pb-0` |
| Event badge | `rounded border px-1.5 py-0.5 font-mono text-[10px]` | `rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase` + tone color |
| Time | `shrink-0 font-mono tabular-nums text-muted` | `shrink-0 font-mono tabular-nums text-text-muted` |
| Confirm dialog | `rounded-[10px] border p-4` + backdrop `bg-black/70` | `rounded-lg border p-4 shadow-lg`, backdrop `bg-black/60` |
| Auth unlock button | `border border-[#2563eb] bg-[#1d4ed8] text-white` | `border border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700` |

**Migration path:** introduce the `cardSurface` const once (`border border-border rounded-lg bg-bg-card p-4 shadow-sm transition-colors duration-250`) and replace the six repeated `cardSurface` usages, then work section-by-section top to bottom. Do not change component behavior or state — only class names.
