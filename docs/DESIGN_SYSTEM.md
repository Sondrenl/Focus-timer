# Focus Timer (Pomodor) — Visual Design System ("Luminous Cotton")

This document defines the canonical visual design language of **Focus Timer (Pomodor)**. It serves two purposes:

1. **Ecosystem Consistency (Part I)**: Extracts the portable **"Luminous Cotton"** Material Design 3 visual language — colors, surfaces, typography, radii, elevation, shell layout, component patterns, data visualizations, motion, and accessibility — so new apps in the same family share an immediately recognizable aesthetic and ergonomics.
2. **Focus Timer Application Guide (Part II)**: Captures Pomodor-specific brand assets, cardless hero workspaces, domain color mappings, and signature animations.

> **Source of truth**: Runtime tokens live in [`src/index.css`](../src/index.css) (Tailwind CSS v4 `@theme`). Update this document whenever tokens, layout geometry, or core UI patterns change.

## Table of Contents

- [Part I — Ecosystem Core ("Luminous Cotton" Design Language)](#part-i--ecosystem-core-luminous-cotton-design-language)
  - [1. Design Philosophy, Feel & Anti-Patterns](#1-design-philosophy-feel--anti-patterns)
  - [2. Color & Surface Token System](#2-color--surface-token-system)
  - [3. Typography System](#3-typography-system)
  - [4. Shape, Concentric Radii, Borders & Elevation](#4-shape-concentric-radii-borders--elevation)
  - [5. App Shell, Layout Tiers & Responsive Ergonomics](#5-app-shell-layout-tiers--responsive-ergonomics)
  - [6. Iconography & Visual Motifs](#6-iconography--visual-motifs)
  - [7. Core Component Patterns](#7-core-component-patterns)
  - [8. Data Visualization Grammar](#8-data-visualization-grammar)
  - [9. Motion, States & Accessibility](#9-motion-states--accessibility)
  - [10. Ecosystem Starter Kit (Building a New App)](#10-ecosystem-starter-kit-building-a-new-app)
- [Part II — Focus Timer (Pomodor) Application Conventions](#part-ii--focus-timer-pomodor-application-conventions)
  - [11. Brand Identity & PWA Metadata](#11-brand-identity--pwa-metadata)
  - [12. Cardless Hero Workspaces](#12-cardless-hero-workspaces)
  - [13. Domain Color Mapping](#13-domain-color-mapping)
  - [14. Signature Organic Animation & Celebration](#14-signature-organic-animation--celebration)
- [Part III — Visual Consistency & New-App Checklist](#part-iii--visual-consistency--new-app-checklist)

---

# Part I — Ecosystem Core ("Luminous Cotton" Design Language)

Everything in Part I is domain-agnostic and designed to be reused directly across sibling web apps and PWAs.

## 1. Design Philosophy, Feel & Anti-Patterns

### 1.1 Core Principles

- **Luminous White Canvas**: Build on pure `#FFFFFF` with generous whitespace so primary tools and data breathe without heavy page backgrounds or dark chrome.
- **Tonal Layering Over Heavy Chrome**: Separate hierarchy using subtle neutral surface steps (`#FFFFFF` → `#F5F6F8` → `#EEEFF3` → `#E2E5EA`), whisper-soft elevation shadows (3%–6% black opacity), and translucent hairline borders (`outline-variant` at `/15`–`/30`). Avoid heavy drop shadows and stark solid box outlines.
- **Concentric M3 Rounded Geometry**: Every container, control, bar, and scrollbar is generously rounded via Material Design 3 Extra-Large radii (`rounded-full`, `rounded-3xl`, `rounded-2xl`, `rounded-xl`, `rounded-lg`). Avoid sharp square corners.
- **Mobile-First Ergonomics**: Size interactive controls for comfortable thumb use (`44px–48px` minimum targets on mobile), keep inputs at `16px` (`text-base`) on small screens to avoid iOS Safari auto-zoom, anchor modals near the top on mobile to clear virtual keyboards, and support effortless drawer swipe gestures.
- **Restrained Functional Color**: Anchor each app with one primary brand accent over neutral cotton surfaces. Reserve saturated colors for semantic status (success, warning, error), data storytelling, and user-chosen categories.
- **Offline-First Craft**: Self-host variable sans and monospace `.woff2` fonts locally and build lightweight data visualizations with custom SVG/HTML instead of heavy charting libraries.

### 1.2 Personality & Sensory Feel

- **Quiet Instrument, Not Admin Panel**: What the app *leaves out* defines its calm feel as much as its tokens. The header stays transparent with just a single utility toggle, the desktop rail rests silently at `72px`, and primary workspaces have no page heading, no enclosing card border, and no intro copy — just a selector pill, one focal circular instrument, and tactile round controls.
- **Geometric at Rest, Organic in Motion**: Keep stillness Swiss-clean (pristine circles, `tabular-nums`, hairline borders), then reward interaction and activity with warm, human touches: slow breathing motion when active, brief pastel confetti reserved strictly for meaningful completions, expressive emoji avatars, friendly `M T W T F S S` habit pips, and tactile `active:scale-95` presses.
- **Sensory Restraint**: Audio uses soft synthesized chimes paired with an always-reachable top-right mute toggle. Prefer inline status feedback (saved pills, quiet single-line chart inspectors) over stacked popup toasts or jumping floating tooltips.

### 1.3 Voice & Copy Density

- **Concise Titles**: Favor 1–2 word view and section titles (`Tags`, `Settings`, `Profile`, `Flow`, `Insight`) without marketing taglines or redundant card subtitles.
- **Calm, Reassuring Micro-Copy**: Keep empty states, errors, and completions warm and plain-spoken (e.g., reassuring users their active state is safe, or noting calmly when no data is logged yet for a day).
- **Transparent Confirmations**: Destructive dialogs stay matter-of-fact rather than alarmist — explicitly contrasting what will be deleted against what is preserved in separate tinted summary boxes.

### 1.4 What This Design Language Is NOT (Anti-Patterns)

- **No decorative gradients or neon glows**: Keep surfaces flat, luminous, and tonal.
- **No glassmorphism**: Reserve `backdrop-blur` strictly for modal scrims — never frosted cards, headers, or nav rails.
- **No dense multi-column data tables**: Express history and breakdowns through cards, habit pips, and proportional bars.
- **No crowded chrome**: Avoid multi-button sticky top navbars, breadcrumbs, or persistent search bars.
- **No floating chart tooltips**: Use fixed single-line inline inspector bars below charts so touch screens stay unobstructed and values never jump around.
- **No verbose card subtitles, heavy dark borders, deep drop shadows, or noisy toast stacks**.

## 2. Color & Surface Token System

The design language is **light-only** (`<meta name="color-scheme" content="light" />`). All semantic tokens are defined in `src/index.css` under Tailwind CSS v4 `@theme` and exposed as utilities like `bg-md-primary`, `text-md-on-surface`, and `border-md-outline-variant`.

### 2.1 Brand & Accent Tokens

| Role | Token | Hex | Interactive / Notes |
| :--- | :--- | :--- | :--- |
| Primary | `--color-md-primary` | `#6750A4` | Primary brand actions, active indicators |
| Primary Hover | `--color-md-primary-hover` | `#584192` | Hover state for filled primary buttons & FABs |
| On Primary | `--color-md-on-primary` | `#FFFFFF` | Text/icons on primary fill |
| Primary Container | `--color-md-primary-container` | `#EADDFF` | Active nav items, segmented tabs, text selection |
| On Primary Container | `--color-md-on-primary-container` | `#21005D` | Text/icons on primary container |
| Secondary | `--color-md-secondary` | `#625B71` | Supporting accent icons & secondary actions |
| On Secondary | `--color-md-on-secondary` | `#FFFFFF` | Text/icons on secondary fill |
| Secondary Container | `--color-md-secondary-container` | `#E8DEF8` | Tonal buttons & soft secondary surfaces |
| Secondary Container Hover | `--color-md-secondary-container-hover` | `#DED3EE` | Hover state for tonal buttons |
| On Secondary Container | `--color-md-on-secondary-container` | `#1D192B` | Text/icons on secondary container |
| Tertiary | `--color-md-tertiary` | `#7D5260` | Subtle accent variety (e.g., audio/completion KPIs) |
| On Tertiary | `--color-md-on-tertiary` | `#FFFFFF` | Text/icons on tertiary fill |
| Tertiary Container | `--color-md-tertiary-container` | `#FFD8E4` | Soft rose container accent |
| On Tertiary Container | `--color-md-on-tertiary-container` | `#31111D` | Text/icons on tertiary container |

### 2.2 Neutral Cotton Surface Ladder

| Role | Token | Hex | Primary Usage |
| :--- | :--- | :--- | :--- |
| Background / Canvas | `--color-md-background` | `#FFFFFF` | App viewport background |
| Surface | `--color-md-surface` | `#FFFFFF` | Base outlined card surface |
| Container Lowest | `--color-md-surface-container-lowest` | `#FFFFFF` | Pure recessed/elevated base |
| Container Low | `--color-md-surface-container-low` | `#FFFFFF` | Section cards, nav rail, elevated buttons |
| Surface Variant | `--color-md-surface-variant` | `#F5F6F8` | Inactive switch tracks, progress tracks, archived badges |
| Container | `--color-md-surface-container` | `#F5F6F8` | Filled cards, recessed wells, subtle control pills, `<kbd>` chips |
| Container High | `--color-md-surface-container-high` | `#EEEFF3` | Inputs, modals, secondary circular controls, chart tracks |
| Container Highest | `--color-md-surface-container-highest` | `#E2E5EA` | Focused inputs, hover state on high controls, skeleton shimmer |

### 2.3 Ink & Outline Tokens

| Role | Token | Hex | Primary Usage |
| :--- | :--- | :--- | :--- |
| On Background / Surface | `--color-md-on-background` / `--color-md-on-surface` | `#1E1B16` | Warm charcoal primary ink (headings, counters, body labels) |
| On Surface Variant | `--color-md-on-surface-variant` | `#4B5563` | Secondary copy, descriptions, inactive nav labels |
| Outline | `--color-md-outline` | `#71717A` | Muted captions, timestamps, placeholders, resting icons |
| Outline Variant | `--color-md-outline-variant` | `#E5E7EB` | Hairline borders, dividers, scrollbar thumb (hover: `#D1D5DB`) |

### 2.4 Semantic & Status Colors

| Meaning | Classes / Tokens | Value / Pattern |
| :--- | :--- | :--- |
| Error / Destructive | `--color-md-error` (`#B3261E`), `--color-md-on-error` (`#FFFFFF`), `--color-md-error-container` (`#F9DEDC`), `--color-md-on-error-container` (`#410E0B`) | Standard error borders (`border-md-error/25`), tinted panels (`bg-md-error/10`, `bg-md-error/5`), destructive filled hover (`hover:bg-red-700`) |
| Success / Saved / Connected | Tailwind Emerald | `text-emerald-600`, `text-emerald-700`, `bg-emerald-500/10`, `border-emerald-500/20` |
| Warning / Session Expiry / Goal | Tailwind Amber | `text-amber-600`, `text-amber-900`, `bg-amber-500/10`, `border-amber-500/25`, status dot `bg-amber-500` |
| Third-Party Identity Exception | Google Sign-In button | Official light-mode spec: `bg-white text-[#1f1f1f] border-[#747775]/40 hover:bg-[#f8f9fa]` with 4-color Google mark (`#4285F4`, `#34A853`, `#FBBC05`, `#EA4335`) |

### 2.5 Dynamic Category Color Tinting Rule

When rendering user-defined or arbitrary hex colors (such as tags, categories, or series accents), never interpolate raw strings directly into styles or append alpha digits to shorthand `#RGB` hex values:

1. Validate and normalize the hex string (`sanitizeHexColor` in [`src/utils/colors.ts`](../src/utils/colors.ts)).
2. Expand `#RGB` → `#RRGGBB` and append an 8-digit hex alpha suffix (`getAlphaColor`):
   - `'22'` (~13% opacity): track rings, active status pills, subtle badges.
   - `'25'` (~15% opacity): tinted icon tiles, category chips, swatch backgrounds.

---

## 3. Typography System

### 3.1 Font Families (Self-Hosted)

Fonts are bundled locally in `src/assets/fonts/` with `font-display: swap` and antialiased rendering (`-webkit-font-smoothing: antialiased`, `-moz-osx-font-smoothing: grayscale`):

| Token | Font Stack | Weights | Asset |
| :--- | :--- | :--- | :--- |
| `--font-sans` | `"Roboto Flex", "Roboto", system-ui, -apple-system, sans-serif` | Variable `300 900` | `src/assets/fonts/roboto-flex-latin.woff2` |
| `--font-mono` | `"Droid Sans Mono", monospace` | Regular `400` | `src/assets/fonts/droid-sans-mono-latin.woff2` |

### 3.2 Type Scale

| Role | Classes | Ink Token | Usage |
| :--- | :--- | :--- | :--- |
| Hero Display Counter | `text-5xl md:text-6xl` (timer) or `text-6xl md:text-7xl` (counter), `font-mono font-extrabold tracking-tighter tabular-nums leading-none` | `text-md-on-surface` | Centered hero readouts |
| Page Title (`h2`) | `text-2xl font-bold` | `text-md-on-surface` | Top-of-view headings |
| Modal Title (`h2`) | `text-lg md:text-xl font-bold` | `text-md-on-surface` | Dialog header title |
| Card / Section Title (`h3`) | `text-base font-bold` | `text-md-on-surface` | Card headers |
| Dashboard Group Eyebrow (`h3`) | `text-sm font-bold uppercase tracking-wide` | `text-md-on-surface` | Analytics group labels (`Focus`, `Coffee`, `Insight`) |
| KPI Metric Value | `text-2xl font-extrabold tracking-tight` (numeric) / `text-xl font-bold tracking-tight` (text) | `text-md-on-surface` | Summary stat cards |
| Row / Control Label | `text-sm font-semibold` (or `font-medium` in nav/lists) | `text-md-on-surface` | Settings rows, nav links, form rows |
| Body / Secondary Copy | `text-xs leading-relaxed` (or `text-xs sm:text-sm` in insight panels) | `text-md-on-surface-variant` | Explanations, helper text, card subtitles |
| Form Field Label | `text-xs font-semibold px-1` | `text-md-on-surface-variant` | Above inputs and controls |
| Micro-label / Badge / `<kbd>` | `text-[11px]` or `text-[10px]`, `font-medium`/`font-semibold`, `uppercase tracking-wider` or `font-mono` | `text-md-outline` / `text-md-on-surface-variant` | Sub-captions, chart ticks, shortcut keys, brand subtitle |

### 3.3 Numeric Stability Rule

Always apply `tabular-nums` to live counters, durations, percentages, slider readouts, and aligned chart values so digits never jitter horizontally during updates. Pair with `font-mono` for hero readouts and compact ratios (e.g., `45m / 120m (37%)`).

---

## 4. Shape, Concentric Radii, Borders & Elevation

### 4.1 Radius Token Scale

Because `src/index.css` overrides Tailwind's default `--radius-*` variables inside `@theme`, the utility classes map directly to generous M3 radii:

| Token | Utility | Value | Primary Usage |
| :--- | :--- | :--- | :--- |
| `--radius-xs` | `rounded-xs` | `4px` | Tiny micro accents |
| `--radius-sm` | `rounded-sm` | `8px` | Small chips |
| `--radius-md` | `rounded-md` | `12px` | Inline micro badges (e.g., `CURRENT`) |
| `--radius-lg` | `rounded-lg` | `16px` | Inner bar fills, habit pips |
| `--radius-xl` | `rounded-xl` | `20px` | Inner controls, segmented buttons, icon buttons, bar tracks, option rows |
| `--radius-2xl` | `rounded-2xl` | `24px` | Inset panels, inputs, nav items, dropdown menus, icon tiles |
| `--radius-3xl` | `rounded-3xl` | `28px` | Outer cards, modals, period navigator bars, large avatars |
| `--radius-full` | `rounded-full` | `9999px` | Buttons, pills, FABs, switches, progress tracks, avatars, dots, scrollbars |

**Concentric Nesting Rule**: Step radii down cleanly from outer containers to inner elements:

```text
Card / Modal (rounded-3xl, 28px)
  └─ Inset panel / Icon tile / Input (rounded-2xl, 24px)
       └─ Inner button / Bar track / Dropdown option (rounded-xl, 20px)
            └─ Inner bar fill / Habit pip (rounded-lg, 16px)
```

Reserve `rounded-full` for pill actions, switches, status dots, progress tracks, avatars, and circular FABs.

### 4.2 Elevation Shadow Scale

Shadows are intentionally whisper-soft, combining subtle ambient spread with a crisp low-opacity contact shadow:

| Token | CSS Value | Primary Usage |
| :--- | :--- | :--- |
| `--shadow-xs` | `0px 1px 2px rgba(0, 0, 0, 0.03)` | Nav rail resting, pills, circular secondary controls, KPI cards, icon tiles |
| `--shadow-elevation-1` | `0px 1px 3px 1px rgba(0, 0, 0, 0.04), 0px 1px 2px 0px rgba(0, 0, 0, 0.06)` | Elevated cards, elevated buttons, hover state on tag cards |
| `--shadow-elevation-2` | `0px 2px 6px 2px rgba(0, 0, 0, 0.04), 0px 1px 2px 0px rgba(0, 0, 0, 0.06)` | Hover-expanded desktop rail, dropdown menus, hero circular FAB |
| `--shadow-elevation-3` | `0px 4px 8px 3px rgba(0, 0, 0, 0.04), 0px 1px 3px 0px rgba(0, 0, 0, 0.06)` | Modals, mobile slide-over drawer, hero FAB hover |
| `--shadow-elevation-4` | `0px 6px 10px 4px rgba(0, 0, 0, 0.04), 0px 2px 3px 0px rgba(0, 0, 0, 0.06)` | Highest transient overlays (reserved) |

### 4.3 Hairline Border Opacity Tiers

Prefer translucent `border-md-outline-variant` over opaque gray outlines:

| Tier | Class | Usage |
| :--- | :--- | :--- |
| Subtle internal | `border-md-outline-variant/15` | Card section dividers, recessed duration wells |
| Standard card | `border-md-outline-variant/20` | Canonical luminous section cards, KPI cards, stat rows |
| Interactive / structural | `border-md-outline-variant/30` | Nav rail right edge, interactive list cards, period bars, modal headers |
| Floating / crisp | `border-md-outline-variant` (100%) | Floating dropdown menus, dropdown trigger pills, outlined `Card` variant |
| Empty state | `border-2 border-dashed border-md-outline-variant/40` | Dashed empty-list placeholders |

---

## 5. App Shell, Layout Tiers & Responsive Ergonomics

### 5.1 Shell Architecture

```mermaid
flowchart LR
    subgraph Desktop["Desktop (lg >= 1024px)"]
        Rail["Fixed Left Rail (72px → 256px on hover)"]
        MainWrap["Workspace (pl-[72px], h-screen, overflow-hidden)"]
        Hdr["Transparent Header (right utility icon)"]
        Main["Scrollable <main> (p-6)"]
        Rail --- MainWrap
        MainWrap --> Hdr
        MainWrap --> Main
    end
```

- **Desktop (`lg` ≥ `1024px`)**: Fixed viewport (`lg:h-screen lg:w-screen lg:overflow-hidden`). Left Navigation Rail stays collapsed at `lg:w-[72px]` (`shadow-xs`) and expands smoothly on hover to `lg:hover:w-64` (`shadow-elevation-2`), revealing labels via `opacity-0 lg:group-hover:opacity-100`. Main content shifts by `lg:pl-[72px]` and scrolls independently inside `<main>`.
- **Mobile & Tablet (`< lg`)**: Natural `min-h-[100dvh]` page scroll. Navigation collapses to a `w-64` slide-over drawer (`shadow-elevation-3`) over a `bg-black/25` backdrop scrim, opened by a top-left `w-11 h-11 rounded-2xl` menu button or a dominant horizontal swipe gesture (`|deltaX| > 1.5 * |deltaY|`, threshold `50px`, ignored when starting inside `input, textarea, select`).
- **Header**: Transparent (`bg-transparent px-4 lg:px-6 py-3 shrink-0`). Left slot holds the mobile drawer trigger; right slot holds compact circular utility toggle button(s) (`w-11 h-11 lg:w-10 lg:h-10 rounded-full`).
- **Navigation Rail Hierarchy**:
  1. **Top Brand Tile**: `w-11 h-11 rounded-2xl bg-md-primary text-white` icon + app name/subtitle. Routes directly home (do not duplicate a separate "Home" item in the nav list).
  2. **Primary Nav Stack**: Vertically stacked `rounded-2xl` buttons (`gap-2`). Active state uses `bg-md-primary-container text-md-on-primary-container font-semibold shadow-xs` with icon scaled `scale-110 text-md-primary`.
  3. **Bottom Account / Profile Row**: Separated by `border-t border-md-outline-variant/20 pt-3`, displaying avatar emoji, HTTPS avatar photo, or muted `User` icon with optional `w-2.5 h-2.5 bg-amber-500 ring-2 ring-md-surface-container` status dot.

### 5.2 Content Container Width Tiers

| Width Class | Max Width | Typical Views |
| :--- | :--- | :--- |
| `max-w-xl` | `576px` | Cardless hero workspaces (`TimerWorkspace`, `CoffeeWorkspace`) & centered `ViewErrorBoundary` |
| `max-w-3xl` | `768px` | Vertical stacks of configuration/account cards (`SettingsView`, `ProfileView`, `gap-6`) |
| `max-w-4xl` | `896px` | Analytics dashboards & 2-column management grids (`StatisticsView`, `TagManager`, `gap-6`) |

Standard view padding is `py-6 px-4` inside `<main>` (`p-2 pb-8 sm:p-4 lg:p-6`).

### 5.3 Mobile-First Touch & Viewport Ergonomics

- **Touch Targets**: `min-h-[44px]` to `min-h-[48px]` (or `w-11 h-11` / `w-14 h-14`) on mobile, tightening naturally at `md:`.
- **Anti-Zoom Inputs**: Text, number, and date inputs use `text-base md:text-sm` (`16px` on mobile) so iOS Safari never auto-zooms on focus.
- **Keyboard-Safe Modals**: Dialogs anchor to the top on mobile (`items-start pt-3 max-h-[calc(100dvh-1.5rem)] overflow-y-auto`) so virtual keyboards do not cover submit buttons, then center on desktop (`md:items-center md:max-h-none md:overflow-visible`).
- **Touch Polish**: Global `-webkit-tap-highlight-color: transparent` and `touch-action: manipulation` on interactive controls; guard sticky hover transforms on dense touch grids with `[@media(hover:hover)]`.

---

## 6. Iconography & Visual Motifs

### 6.1 Icon Library & Sizing Ladder

Use `lucide-react` stroke icons exclusively for UI chrome:

| Size | Usage |
| :--- | :--- |
| `w-3.5 h-3.5` | Small buttons, inline badges, secondary actions |
| `w-4 h-4` | Eyebrow headers, dropdown icons, inline indicators |
| `w-5 h-5` | Navigation rail, section icon tiles, header toggles, secondary controls |
| `w-6 h-6` | KPI card icon tiles, mobile menu trigger, error card badge |
| `w-7 h-7` – `w-9 h-9` | Hero workspace emblems and primary circular FAB icons |

### 6.2 Custom Brand Icons

Custom SVG brand marks follow `lucide-react` discipline: `viewBox="0 0 24 24"`, `fill="none"`, `stroke="currentColor"`, `strokeWidth="2"`, `strokeLinecap="round"`, `strokeLinejoin="round"`, seated inside a `w-11 h-11 rounded-2xl bg-md-primary text-white shadow-xs` brand tile.

### 6.3 Signature Tinted Rounded-2xl Icon Tile

A defining motif across the entire ecosystem is placing a colored stroke icon inside a 10%–15% tinted `rounded-2xl` square container:

- **Section header tile**: `w-10 h-10 rounded-2xl bg-md-primary/10 text-md-primary` (or `secondary` / `tertiary` / `amber-500` / `md-error`).
- **KPI / Insight / Error tile**: `w-12 h-12 rounded-2xl bg-<accent>/10 text-<accent>`.
- **Hero emblem tile**: `w-14 h-14 rounded-2xl bg-<accent>/15 text-<accent> shadow-xs`.

---

## 7. Core Component Patterns

All foundational primitives live in `src/components/ui/` and merge classes safely with `clsx` + `tailwind-merge`.

| Component | Canonical Pattern |
| :--- | :--- |
| **`Button`** ([`Button.tsx`](../src/components/ui/Button.tsx)) | Pill shape (`rounded-full`), `active:scale-95 transition-all duration-200`, `disabled:opacity-50`. **5 variants**: `filled` (`bg-md-primary text-md-on-primary hover:bg-md-primary-hover`), `tonal` (`bg-md-secondary-container text-md-on-secondary-container hover:bg-md-secondary-container-hover`), `outlined` (`border-md-outline text-md-primary hover:bg-md-primary/5`), `text` (`text-md-primary hover:bg-md-primary/10`), `elevated` (`bg-md-surface-container-low text-md-primary shadow-elevation-1`). **4 sizes**: `sm`, `md`, `lg`, `icon` (mobile `min-h` `42px` / `46px` / `52px`). |
| **Hero Circular FAB** | `w-20 h-20 rounded-full shadow-elevation-2 hover:shadow-elevation-3 active:scale-95`, paired beside `w-14 h-14 md:w-12 md:h-12` (or `w-16 h-16 md:w-14 md:h-14`) circular secondary controls in `bg-md-surface-container-high`. |
| **`Card`** ([`Card.tsx`](../src/components/ui/Card.tsx)) | `rounded-3xl overflow-hidden`. Standard luminous section card recipe: `variant="filled"` overridden with `p-6 bg-md-surface-container-low border border-md-outline-variant/20`. Variants: `elevated`, `filled`, `outlined`. |
| **`Input`** ([`Input.tsx`](../src/components/ui/Input.tsx)) | Tonal field: `px-4 py-3 md:py-2.5 rounded-2xl bg-md-surface-container-high border border-transparent text-base md:text-sm`. Focus shifts to `bg-md-surface-container-highest border-md-primary`. Error uses `border-md-error bg-md-error-container/20`. Range sliders use `h-2.5 rounded-full accent-md-primary bg-md-surface-container-highest`. |
| **`Switch`** ([`Switch.tsx`](../src/components/ui/Switch.tsx)) | Track `h-7 w-12 rounded-full border-2 border-transparent` (`bg-md-primary` on, `bg-md-surface-variant` off); white circular thumb `h-6 w-6 bg-white shadow-sm` translating `translate-x-5`. Clickable row wrapper stops button propagation cleanly. |
| **`Modal`** ([`Modal.tsx`](../src/components/ui/Modal.tsx)) | Scrim `bg-black/40 backdrop-blur-sm`. Dialog `w-full max-w-md bg-md-surface-container-high rounded-3xl p-4 md:p-6 shadow-elevation-3`. Header divided by `border-b border-md-outline-variant/30`; footer actions aligned right over `border-t border-md-outline-variant/20` (`text` Cancel + `filled` Confirm). Includes focus trap, Escape handling, and focus restoration. |
| **Dropdown Menu** | Trigger: `bg-white border border-md-outline-variant rounded-2xl md:rounded-full shadow-xs` (open ring `border-md-primary/50 ring-2 ring-md-primary/10`). Floating menu: `bg-white border border-md-outline-variant rounded-2xl p-2 md:p-1.5 shadow-elevation-2` with `role="listbox"` options (`bg-md-primary-container` when selected) and optional bottom action row. |
| **Underline Tabs** | Bordered bottom bar `border-b border-md-outline-variant/30` with active tab `border-b-2 border-md-primary text-md-primary -mb-[5px]` and rounded count pills (`rounded-full bg-md-surface-container`). |
| **Adaptive Segmented Control** | Desktop (`lg:`): inline pill bar (`p-1 bg-md-surface-container rounded-2xl border border-md-outline-variant/30`) with active `bg-md-primary-container text-md-on-primary-container rounded-xl`. Mobile (`< lg`): `grid-cols-3 gap-1.5` full-width touch grid with `min-h-[44px]` cells. |
| **Danger Zone Card** | Luminous card with `border-md-error/25` and error-tinted `w-10 h-10` icon tile. Pairs an escalating **outlined** destructive option (`bg-md-surface-container/60`) beside a **filled** critical wipe option (`bg-md-error/5 border-md-error/25` + `bg-md-error text-white hover:bg-red-700`). Confirmation modal summarizes deleted items in a `bg-md-error/10` box and preserved items in a `bg-md-surface-container` box. |

---

## 8. Data Visualization Grammar

Charts use lightweight, zero-dependency SVG and HTML flex/grid layouts — never third-party chart bundles.

- **KPI Stat Row**: `grid-cols-1 sm:grid-cols-3 gap-4` of luminous cards (`p-5 shadow-xs`), each containing a `w-12 h-12 rounded-2xl` tinted icon tile, bold `text-2xl` value, and `text-xs` caption.
- **Donut Chart**: Clean SVG stroked circles (`fill="none"`, `strokeLinecap="butt"`). Active slice expands `+4px` stroke width with `drop-shadow-md` while inactive slices dim to `opacity: 0.35`. Center displays dynamic percentage/label/total; paired beside an interactive legend list (`role="button"` rows with active `bg-md-surface-container-high ring-1 ring-md-primary/30`).
- **Vertical Column Bar Chart**: Contained in `bg-md-surface-container/30 border border-md-outline-variant/20 rounded-2xl h-44 sm:h-52`. Each bar sits inside a `rounded-xl bg-md-surface-container-high p-0.5` track with a `rounded-lg` fill (`bg-md-primary/70` normal, `/90` today, solid selected; **8% minimum visible height** for non-zero values). Always pair with a single-line status inspector bar directly beneath. When series exceed 6 bars on narrow screens (`< sm`), swap to horizontal progress rows.
- **Horizontal Progress Rows**: Rounded pill tracks (`h-2` or `h-2.5 rounded-full bg-md-surface-container-high`) with **6% minimum visible width** for non-zero values and tabular right-aligned durations/counts.
- **Weekly Habit Rhythm Cards**: Monday–Sunday `w-6 h-6 rounded-lg` day pips: active day `bg-md-primary text-white shadow-xs`, today with no data `border border-md-primary/60 text-md-primary`, inactive `bg-md-surface-container-high/80 text-md-outline/60`. Highlight current week with `bg-md-primary/5 border-md-primary/30 ring-1 ring-md-primary/20` and a `CURRENT` micro-badge (`text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-md-primary text-white`). Include a `h-1.5` bottom volume bar.

---

## 9. Motion, States & Accessibility

### 9.1 Motion Timing Scale

| Duration | Usage |
| :--- | :--- |
| `duration-150` | Inputs, modal entrance (`fade-in zoom-in-95`), donut highlight, subtle hover colors |
| `duration-200` | Buttons, switches, desktop rail expand/collapse, mobile drawer & backdrop |
| `duration-300` | Vertical/horizontal bar height/width updates, cycle milestone dots |
| `duration-500` | Daily goal & weekly volume progress bar fills |

Interactive presses use subtle tactile compression (`active:scale-95`).

### 9.2 Loading, Feedback & Empty States

- **Skeletons**: Match the target component's exact dimensions using `bg-md-surface-container-highest animate-pulse` (or `rounded-full` pill bars / `rounded-2xl` blocks) with `aria-busy="true"` and descriptive `aria-label`. Never flash placeholder zeros during hydration.
- **Saved Toast Pill**: Inline `rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 text-xs font-semibold` next to the page title (auto-clears after ~2s).
- **Background Sync Indicator**: Compact `rounded-full bg-md-surface-container` pill with a pulsing `w-2 h-2 rounded-full bg-md-primary animate-pulse` dot.
- **Warning Banner**: `p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25` with solid `bg-amber-600 text-white rounded-xl` recovery action.
- **Empty States**: Centered inside `border-2 border-dashed border-md-outline-variant/40 rounded-3xl p-6 py-16` with muted `w-12 h-12 rounded-2xl bg-md-surface-container` icon tile, short headline, helper sentence, and optional `tonal` CTA.
- **Error Boundary Recovery**: Centered `max-w-xl` card with `border-md-error/25`, `w-12 h-12 bg-md-error/10 text-md-error` icon tile, calm explanation, and `filled` / `tonal` / `outlined` recovery actions.

### 9.3 Accessibility & Keyboard Hygiene

- Use `focus:outline-none focus-visible:ring-2 focus-visible:ring-md-primary` on custom interactive elements.
- Trap focus inside open dialogs, close on `Escape` when dismissible, and restore focus to the opener on close.
- Display keyboard shortcut cues only on `sm:` and larger (`hidden sm:flex items-center gap-4 text-[11px] font-mono text-md-outline`) using styled `<kbd className="px-1.5 py-0.5 rounded bg-md-surface-container border border-md-outline-variant/40">`.
- Suppress global single-key shortcuts whenever focus is inside `input`/`textarea`/`select`/`contentEditable`, an overlay (`[role="dialog"]`, `[role="listbox"]`) is open, or state is hydrating.

---

## 10. Ecosystem Starter Kit (Building a New App)

### 10.1 Copy-Paste Tailwind CSS v4 Baseline

```css
@import "tailwindcss";

@theme {
  /* Luminous Cotton Palette — swap only primary/secondary/tertiary for a sibling app hue */
  --color-md-primary: #6750A4;
  --color-md-primary-hover: #584192;
  --color-md-on-primary: #FFFFFF;
  --color-md-primary-container: #EADDFF;
  --color-md-on-primary-container: #21005D;
  --color-md-secondary: #625B71;
  --color-md-on-secondary: #FFFFFF;
  --color-md-secondary-container: #E8DEF8;
  --color-md-secondary-container-hover: #DED3EE;
  --color-md-on-secondary-container: #1D192B;
  --color-md-tertiary: #7D5260;
  --color-md-on-tertiary: #FFFFFF;
  --color-md-tertiary-container: #FFD8E4;
  --color-md-on-tertiary-container: #31111D;
  --color-md-error: #B3261E;
  --color-md-on-error: #FFFFFF;
  --color-md-error-container: #F9DEDC;
  --color-md-on-error-container: #410E0B;
  --color-md-background: #FFFFFF;
  --color-md-on-background: #1E1B16;
  --color-md-surface: #FFFFFF;
  --color-md-on-surface: #1E1B16;
  --color-md-surface-variant: #F5F6F8;
  --color-md-on-surface-variant: #4B5563;
  --color-md-outline: #71717A;
  --color-md-outline-variant: #E5E7EB;
  --color-md-surface-container-lowest: #FFFFFF;
  --color-md-surface-container-low: #FFFFFF;
  --color-md-surface-container: #F5F6F8;
  --color-md-surface-container-high: #EEEFF3;
  --color-md-surface-container-highest: #E2E5EA;

  /* M3 Extra-Large Radius Scale */
  --radius-xs: 4px;
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-xl: 20px;
  --radius-2xl: 24px;
  --radius-3xl: 28px;
  --radius-full: 9999px;

  /* Typography */
  --font-sans: "Roboto Flex", "Roboto", system-ui, -apple-system, sans-serif;
  --font-mono: "Droid Sans Mono", monospace;

  /* Whisper-Soft Elevations */
  --shadow-xs: 0px 1px 2px rgba(0, 0, 0, 0.03);
  --shadow-elevation-1: 0px 1px 3px 1px rgba(0, 0, 0, 0.04), 0px 1px 2px 0px rgba(0, 0, 0, 0.06);
  --shadow-elevation-2: 0px 2px 6px 2px rgba(0, 0, 0, 0.04), 0px 1px 2px 0px rgba(0, 0, 0, 0.06);
  --shadow-elevation-3: 0px 4px 8px 3px rgba(0, 0, 0, 0.04), 0px 1px 3px 0px rgba(0, 0, 0, 0.06);
  --shadow-elevation-4: 0px 6px 10px 4px rgba(0, 0, 0, 0.04), 0px 2px 3px 0px rgba(0, 0, 0, 0.06);
}

@layer base {
  button:not(:disabled),
  [role="button"]:not([aria-disabled="true"]) {
    cursor: pointer;
  }
}

*,
*::before,
*::after {
  -webkit-tap-highlight-color: transparent;
}

html,
body {
  margin: 0;
  font-family: var(--font-sans);
  background-color: #ffffff;
  color: #1e1b16;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  overflow-x: hidden;
}

button,
[role="button"],
a,
input,
select,
textarea {
  touch-action: manipulation;
}

::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

::-webkit-scrollbar-track {
  background: transparent;
}

::-webkit-scrollbar-thumb {
  background: #e5e7eb;
  border-radius: 9999px;
}

::-webkit-scrollbar-thumb:hover {
  background: #d1d5db;
}
```

### 10.2 Ecosystem Constants vs. App-Specific Slots

| Keep Constant Across All Apps | Customize Per Sibling App |
| :--- | :--- |
| Neutral cotton surface ladder (`#FFFFFF` → `#E2E5EA`) & warm charcoal ink (`#1E1B16`) | Signature primary/secondary/tertiary hue (keeping the same M3 tonal contrast ratios) |
| Error (`#B3261E`), Emerald success, Amber warning semantics | Custom `24×24` stroke brand mark SVG & favicon |
| `Roboto Flex` + `Droid Sans Mono` self-hosted fonts & type scale | App title, subtitle, and PWA manifest metadata |
| M3 radius scale (`28px`/`24px`/`20px`/`16px`), concentric nesting, whisper-soft shadows | Domain-specific accent colors (e.g., break modes, coffee, category presets) |
| Collapsible left rail (`72px → 256px`), transparent header, `max-w-xl`/`3xl`/`4xl` tiers | Primary workspace hero geometry & domain visualizations |
| Mobile touch targets (`44–48px`), `text-base md:text-sm` inputs, top-anchored modals, tinted `rounded-2xl` icon tiles, motion timing | Keyboard shortcut bindings and celebration effects |

---

# Part II — Focus Timer (Pomodor) Application Conventions

Part II documents visual decisions specific to Pomodor itself.

## 11. Brand Identity & PWA Metadata

- **Name / Subtitle**: `Pomodor` (`font-bold tracking-tight`) / `Focus timer` (`text-[11px] uppercase tracking-wider font-medium`).
- **Brand Mark**: [`EggTimerIcon`](../src/components/ui/EggTimerIcon.tsx) — a geometric mechanical tomato timer line-art icon (`24×24` viewBox, `strokeWidth="2"`, stem, calyx leaves, dial seam, calibration ticks) seated inside the `w-11 h-11 rounded-2xl bg-md-primary text-white` sidebar home tile.
- **Favicon**: [`public/favicon.svg`](../public/favicon.svg) — filled `#6750A4` tomato silhouette with crisp `#FFFFFF` outline and dial ticks.
- **PWA Colors**: `theme_color` and `background_color` set to `#ffffff` in [`index.html`](../index.html) and [`public/manifest.json`](../public/manifest.json), matching the pure `#FFFFFF` canvas.

## 12. Cardless Hero Workspaces

Primary interactive workspaces ([`TimerWorkspace`](../src/components/timer/TimerWorkspace.tsx) and [`CoffeeWorkspace`](../src/components/coffee/CoffeeWorkspace.tsx)) float directly on the pure `#FFFFFF` canvas without an enclosing card border:

1. Centered `TagSelectDropdown` pill at top (`mb-6`).
2. Optional `CycleIndicator` milestone dots (Timer only: active focus pill `w-7 h-2.5 bg-md-primary`, completed `w-2.5 h-2.5 bg-md-primary/80`, upcoming `bg-md-outline-variant/60`; short break active `w-4 h-2 bg-[#00897B] ring-2 ring-[#00897B]/20`; long break active `w-4 h-2 bg-[#F6AE2D] ring-2 ring-[#F6AE2D]/20`).
3. Centered `w-72 h-72 md:w-80 md:h-80` hero circle with `tabular-nums font-mono font-extrabold` readout dead center.
4. Primary `w-20 h-20 rounded-full` hero FAB centered directly below (with flanking circular controls and optional centered reset button).
5. Compact desktop keyboard hint strip (`Space`, `←`, `→`, `R`) or inline coffee cue (`+`).

In `CoffeeWorkspace`, the hero ring stays permanently coffee-themed regardless of tag selection, while the `+` hero FAB and cup tray items tint dynamically with the selected tag color.

## 13. Domain Color Mapping

### 13.1 Timer Modes & Coffee Domain

| Domain / State | Primary Accent | Track / Tint | Where Used |
| :--- | :--- | :--- | :--- |
| **Focus / Work** | Active tag color (default `#6750A4`) | `getAlphaColor(color, '22')` | [`TimerDisplay`](../src/components/timer/TimerDisplay.tsx) ring & floating status pill |
| **Short Break** | `#00897B` (Teal) | `#B2DFDB` (ring/pill), `ring-[#00897B]/20` (dot) | `TimerDisplay`, `CycleIndicator` |
| **Long Break** | `#F6AE2D` (Amber Gold) | `#F6AE2D22` (ring/pill), `ring-[#F6AE2D]/20` (dot) | `TimerDisplay`, `CycleIndicator` |
| **Coffee Workspace** | `#795548` (Warm Roast) | `border-[#795548]/25`, `bg-[#795548]/05`, icon tile `bg-[#795548]/15` | `CoffeeWorkspace` hero ring & emblem |
| **Coffee Untagged Fallback** | `#8D6E63` (Soft Cocoa) | `getAlphaColor('#8D6E63', '25')` | `CoffeeWorkspace` FAB & cup tray |
| **Coffee Statistics KPIs** | `amber-600`, `amber-700`, `amber-800` | `/10` tinted `w-12 h-12 rounded-2xl` icon tiles | [`StatisticsView`](../src/components/stats/StatisticsView.tsx) |
| **Deleted / Unknown Tag** | `#9E9E9E` / `#BDBDBD` | — | Stats & breakdown fallbacks |

### 13.2 Default Tags ([`convex/defaultData.ts`](../convex/defaultData.ts))

| Tag | Hex |
| :--- | :--- |
| Deep Work | `#7E57C2` |
| Study & Learning | `#5C6BC0` |
| Coding & Dev | `#00897B` |
| Writing | `#D81B60` |
| Admin & Emails | `#FB8C00` |

### 13.3 Curated 10-Color Tag Picker Palette ([`TagFormModal.tsx`](../src/components/tags/TagFormModal.tsx))

Arranged in a `grid-cols-5` swatch grid (`w-10 h-10 rounded-full`; selected swatch scales `scale-110 ring-3 ring-md-primary ring-offset-2 ring-offset-md-surface-container` with an inner `w-2.5 h-2.5 bg-white` dot):

| Swatch | Hex | Name |
| :--- | :--- | :--- |
| 1 | `#7E57C2` | Pastel Deep Purple |
| 2 | `#5C6BC0` | Pastel Indigo |
| 3 | `#42A5F5` | Pastel Sky Blue |
| 4 | `#00897B` | Pastel Teal |
| 5 | `#66BB6A` | Pastel Green |
| 6 | `#FFA726` | Pastel Amber / Orange |
| 7 | `#EC407A` | Pastel Pink / Rose |
| 8 | `#AB47BC` | Pastel Magenta |
| 9 | `#7D5260` | Pastel Mauve (M3 Tertiary) |
| 10 | `#78909C` | Pastel Slate Blue |

### 13.4 Time-of-Day Breakdown Accents ([`DayActivityView.tsx`](../src/components/stats/DayActivityView.tsx))

Each row places a `lucide-react` time icon inside a `w-9 h-9 rounded-xl border` badge:

| Period | Icon | Color & Badge |
| :--- | :--- | :--- |
| Morning | `Sunrise` | `text-amber-500`, `bg-amber-500/10 border-amber-500/20` |
| Midday | `Sun` | `text-yellow-600`, `bg-yellow-500/10 border-yellow-500/20` |
| Afternoon | `CloudSun` | `text-orange-500`, `bg-orange-500/10 border-orange-500/20` |
| Evening | `Sunset` | `text-indigo-500`, `bg-indigo-500/10 border-indigo-500/20` |
| Night | `Moon` | `text-purple-500`, `bg-purple-500/10 border-purple-500/20` |

## 14. Signature Organic Animation & Celebration

- **Living Wavy Progress Ring ([`TimerDisplay.tsx`](../src/components/timer/TimerDisplay.tsx))**: When `IDLE` or `PAUSED`, `morphFactor = 0` renders a mathematically perfect SVG circle (`strokeWidth: 11`, `viewBox: 280×280`, `baseRadius: 122`). When `RUNNING`, `morphFactor` eases smoothly to `1` (~1.2s exponential ease) and drives a gentle `requestAnimationFrame` loop using **odd harmonic frequencies** (3-wave + 5-wave plus subtle uniform breathing) to prevent 4-corner squaring. Path attributes update imperatively via DOM refs for 60fps zero-re-render motion and settle back to an exact circle on pause.
- **Session Completion Confetti ([`src/utils/confetti.ts`](../src/utils/confetti.ts))**: Dynamically imported `canvas-confetti` burst (`particleCount: 70`, `spread: 60`, `origin: { y: 0.7 }`) using the pastel ecosystem palette: `['#6750A4', '#D0BCFF', '#7D5260', '#FFD8E4', '#486581', '#38B2AC']`.

---

# Part III — Visual Consistency & New-App Checklist

Use this checklist when reviewing UI pull requests or scaffolding a new app in the ecosystem:

- [ ] **Canvas & palette**: Built on pure `#FFFFFF` with neutral cotton surface steps (`#F5F6F8`, `#EEEFF3`, `#E2E5EA`), warm charcoal ink (`#1E1B16`), and `@theme` semantic tokens (no arbitrary un-tokenized grays).
- [ ] **Light-only consistency**: Declares `<meta name="color-scheme" content="light" />` and avoids stray `dark:*` classes unless a complete dark theme is explicitly implemented.
- [ ] **Concentric radii**: Outer cards/modals use `rounded-3xl` (28px), inset panels/tiles/inputs use `rounded-2xl` (24px), inner controls/tracks use `rounded-xl` (20px), inner fills/pips use `rounded-lg` (16px), and actions/pills/switches use `rounded-full`.
- [ ] **Whisper elevation & hairline borders**: Uses `shadow-xs` / `shadow-elevation-1..3` and translucent `border-md-outline-variant/15..30` rather than heavy drop shadows or dark borders.
- [ ] **Typography & numeric stability**: Uses `Roboto Flex` + `Droid Sans Mono`, matches the type scale, and puts `tabular-nums` on every live counter, duration, percentage, and aligned readout.
- [ ] **Signature icon tiles**: Section/KPI/hero icons use `lucide-react` inside tinted `w-10`/`w-12`/`w-14` `rounded-2xl` containers (`bg-<accent>/10..15`).
- [ ] **Dynamic colors sanitized**: Arbitrary or user-defined hex colors pass through `sanitizeHexColor` / `getAlphaColor` (`'22'` / `'25'` alpha tints) before entering inline styles.
- [ ] **Shell & width discipline**: Collapsible left rail (`72px → 256px`), transparent header, mobile drawer + swipe (suppressed in inputs), and content capped to `max-w-xl` / `max-w-3xl` / `max-w-4xl`.
- [ ] **Mobile ergonomics**: `44–48px` touch targets on mobile, `text-base md:text-sm` on form inputs (anti-iOS-zoom), top-anchored scrollable modals on mobile, and `[@media(hover:hover)]` on hover transforms.
- [ ] **States & feedback**: Geometry-matched `animate-pulse` skeletons (no zero-flash), inline emerald saved toast pills, dashed empty-state cards, and accessible focus rings/modal focus trapping.
- [ ] **Keyboard hygiene**: `<kbd>` hints hidden on mobile (`hidden sm:flex`), and global shortcuts suppressed in editable controls, open overlays, and during hydration.
- [ ] **Visual proof note**: Verified visually across desktop and mobile viewports when changing layout, spacing, or browser-API behaviors (automated checks do not catch visual regressions).
