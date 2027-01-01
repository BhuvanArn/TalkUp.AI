# TalkUp.AI — Web design system

This document describes how the **TalkUp** product should look and feel in the browser. It is aligned with the **implemented tokens** in `src/styles/tailwind.css` (Tailwind v4 `@theme`). When in doubt, **the CSS variables win** — update this file if tokens change.

The foundations follow the post-seminar Figma (UI/UX seminar of 2026-11-06), file **TalkUp — App & Design System** (`N0oUi7zzoaQHvkMVYh2wLM`), pages "Avant / Après", "Foundations" and "Audit". Decisions from that file that the code does not implement yet are listed in [`docs/design/figma-backlog.md`](../docs/design/figma-backlog.md): for those items the Figma is the reference, for everything else the code is.

How to design a change (method, visual options, measurements): [`docs/design/METHODE.md`](../docs/design/METHODE.md), and the `talkup-design` agent skill in `.agents/skills/`.

TalkUp is a career and interview preparation product (applications, CV analysis, roadmap, simulations, agenda, notes, organizations). The UI should feel **clear, professional, and calm**: plenty of whitespace, readable type, a **cool blue** accent in light and a **navy** theme with **pastel** accents in dark.

---

## 1. Visual theme and atmosphere

- **Light canvas**: white page (`--color-background`) with cool-tinted surfaces (`--color-surface` `#f8f9ff`, `--color-surface-raised` `#ecedf6`).
- **Dark canvas**: tinted brand navy, never neutral black. Elevation reads by lightness: night `#0c1526` < inset cards `#111c31` < sidebar `#16223a` < page `#18253f` < raised columns `#1f2e4d` < selected `#24345a`.
- **Accent**: interactive blue `#2b70c9` in light; pastel `#8fb8f4` with **dark labels** in dark ("pastel fill, dark text beats saturated fill, white text").
- **Status colours** go pastel in dark (mint `#8fdba4`, butter `#f2d488`, salmon `#f4a093`).
- **Depth**: borders and surface steps, not shadows. Chrome is separated with hairlines, not tint blocks (the light sidebar is the page surface plus a 1 px right border).
- **Contrast is measured, not eyeballed**: every text tier ≥ 4.5:1 on the surfaces it sits on, disabled labels included; input borders ≥ 3:1. Ratios are written next to the adjusted tokens in `tailwind.css`.
- **Colour carries meaning**: green means success only, accent means interactive only. Non-interactive labels (eyebrows, the org name in the nav) stay neutral.

---

## 2. Color palette and roles

Use **semantic tokens** (`bg-background`, `text-text`, `border-border`, `bg-accent`, …), never hex. Values below: light / dark.

### Brand and interactive

| Role                  | Token                             | Light                | Dark                 | Notes                                                                                                    |
| --------------------- | --------------------------------- | -------------------- | -------------------- | -------------------------------------------------------------------------------------------------------- |
| Accent                | `--color-accent`                  | `#2b70c9`            | `#8fb8f4`            | Links, primary actions, focus ring                                                                       |
| Accent hover / active | `--color-accent-hover`, `-active` | `#205497`, `#163865` | `#a6c8f7`, `#bcd6fa` | Use `text-accent-hover` for accent **text on tinted backgrounds** (light accent is only 4.1–4.4:1 there) |
| Accent tints          | `--color-accent-weak`, `-weaker`  | `#eff1f6`, `#f0f4fa` | `#24345a`, `#1b2a47` |                                                                                                          |
| Primary               | `--color-primary`                 | `#29457a`            | `#8fb8f4`            | Default `Button` fill; same pastel as accent in dark                                                     |
| Label on fills        | `--color-on-accent`               | `#ffffff`            | `#111c31`            | Text/icons on accent, primary and status fills (8.37:1 on dark accent)                                   |
| Label on media        | `--color-on-media`                | `#ffffff`            | `#ffffff`            | Constant white over video, photos, user-picked avatar colours                                            |
| Text link             | `--color-text-link`               | `#2b70c9`            | `#8fb8f4`            |                                                                                                          |

> `text-white` / `bg-white` use the **theme-flipping** `--color-white` (`#fff` light, `#111c31` dark). Do not use `text-white` for a label on a coloured fill: use `text-on-accent`, or `text-on-media` when it must stay white.

### Surfaces

| Role                                  | Token                                                  | Light     | Dark      |
| ------------------------------------- | ------------------------------------------------------ | --------- | --------- |
| Page                                  | `--color-background`                                   | `#fff`    | `#18253f` |
| Soft panel / inset well               | `--color-surface`                                      | `#f8f9ff` | `#111c31` |
| Card that sits inside a raised column | `--color-surface-card`                                 | `#fff`    | `#111c31` |
| Raised (kanban column, cards)         | `--color-surface-raised`                               | `#ecedf6` | `#1f2e4d` |
| Sidebar                               | `--color-surface-sidebar` (+ `border-r border-border`) | `#f8f9ff` | `#16223a` |
| Sidebar hover / selected              | `--color-surface-sidebar-hover`, `-active`             | `#e2e4f0` | `#24345a` |
| Note card                             | `--color-note-card`                                    | `#ecedf6` | `#1f2e4d` |
| Scrim                                 | `--color-scrim` (`bg-scrim/50`)                        | `#000`    | `#000`    |

### Text

| Tier             | Token                                         | Light                  | Dark                   | Min. contrast                               |
| ---------------- | --------------------------------------------- | ---------------------- | ---------------------- | ------------------------------------------- |
| Primary          | `--color-text`                                | `#24242d`              | `#e8e8e8`              |                                             |
| Secondary        | `--color-text-weak`                           | `#383850`              | `#c8d0e0`              |                                             |
| Tertiary         | `--color-text-weaker`                         | `#5f5f77`              | `#b4bdd0`              | 5.31 / 6.49                                 |
| Quaternary       | `--color-text-weakest`                        | `#6a6a7e`              | `#a3aec4`              | 4.53 on `surface-raised` / 5.49 on selected |
| UI idle / active | `--color-text-idle`, `--color-text-active`    | `#57585e`, `#1e2229`   | `#b4bdd0`, `#f0f0f0`   |                                             |
| Disabled label   | `--color-text-disabled` on `--color-disabled` | `#5f5f77` on `#e4e8f0` | `#a3aec4` on `#24345a` | 5.04 / 5.49                                 |

`--color-idle`, `--color-active`, `--color-hover`, `--color-weak`, `--color-weaker`, `--color-weakest` are aliases of the text tiers (they reference them, so they cannot drift).

Figma keeps light `text-weakest` at `#a4a4b2` (2.46:1); the code uses the closest passing value of the same hue, `#6a6a7e`.

### Borders and icons

| Role                                                                                 | Token                                | Light                | Dark                 |
| ------------------------------------------------------------------------------------ | ------------------------------------ | -------------------- | -------------------- |
| Hairline / card border                                                               | `--color-border`                     | `#d9dbeb`            | `#2f3f63`            |
| Strong (decorative)                                                                  | `--color-border-strong`              | `#c8c8d4`            | `#3e5079`            |
| **Input boundary** (inputs, selects, text areas, checkboxes, dashed file drop zones) | `--color-border-input`               | `#8f8fa7` (3.16:1)   | `#5e76ad` (3.4:1)    |
| Hover                                                                                | `--color-border-hover`               | `#5f5f77`            | `#b4bdd0`            |
| Icons                                                                                | `--color-icon`, `--color-icon-hover` | `#5f5f77`, `#24242d` | `#b4bdd0`, `#e8e8e8` |

### Status

Each has base + `-hover` / `-active` + `-weak` / `-weaker` tints. `danger` aliases `error`.

| Status                                 | Light              | Dark      | Dark tint (`-weak`) |
| -------------------------------------- | ------------------ | --------- | ------------------- |
| Success                                | `#0f7b16`          | `#8fdba4` | `#1d3b3a`           |
| Warning                                | `#8a6a17` (5.05:1) | `#f2d488` | `#3b3a2e`           |
| Error                                  | `#c8322a` (5.32:1) | `#f4a093` | `#3f2c3a`           |
| Neutral                                | `#383850`          | `#c8d0e0` | `#2f3f63`           |
| Sent (dot only, `--color-status-sent`) | `#2b70c9`          | `#8fb8f4` | —                   |

`--color-status-sent` is the candidate accent blue and is **not** remapped in the organization view, so a sent application does not turn the same green as an accepted one. The applications board uses it for the sent column too. Never signal status by colour alone (add an icon or a label). The collapsed sidebar rail is the exception decided on 2026-12-04: the 32×16 control is the status colour, and the status word lives in its accessible name, because the control has no room for the word. On the expanded row, the company name can truncate; its `title` is the name alone, so a hover does not glue the status word back onto it.

### Night

The deepest ground, dark in both themes. It carries the interview room, so entering the interview reads as changing rooms. Used by the simulation room, the briefing's camera preview and, in dark only, the landing's problem band.

| Role | Token | Light | Dark | Notes |
| --- | --- | --- | --- | --- |
| Ground | `--color-night` (`bg-night`) | `#111c31` | `#0c1526` | `on-media` text: 17.0:1 / 18.3:1 |
| Tile and control on it | `--color-night-raised` | `#1f2e4d` | `#18253f` | |
| Hairlines, upcoming steps | `--color-night-line` | `#2f3f63` | `#2f3f63` | Decorative |
| Secondary text on it | `--color-night-text-weak` | `#b4bdd0` | `#b4bdd0` | 9.0:1 on the light value |
| Muted device, leave | `--color-night-danger` / `--color-night-on-danger` | `#f4a093` / `#111c31` | same | 8.3:1 both ways on the light value |

Focusable controls on `night` take the **`focus-ring-night`** utility (`tailwind.css`, next to `focus-ring`): an `on-media` ring with a `night` offset, because the accent ring is too weak there. A device that is off is `night-danger`, not a `video-off` colour. The side panel is an ordinary themed surface.

### Organization view

`:root[data-view='organization']` (set by `NavigationProvider`) remaps **only** `accent`, `primary` and `text-link` to emerald. Light uses the deep `#0f6b4c` (6.51:1 with a white label) so it never reads as a success message; dark keeps `#2fc48f` (no Figma value yet, see the backlog). Surfaces are unchanged, and non-interactive org labels (the "Organization" eyebrow, the org name in the sidebar) use neutral text tokens.

### User-chosen accents

Profile appearance lets a user pick an avatar colour (`#2B70C9`, `#1D9E75`, …). These are literal hex in both themes: put `text-on-media` on them. The default avatar colour follows `var(--color-accent)` and therefore uses `text-on-accent`.

---

## 3. Typography

### Font families

| Role      | Token                       | Usage                                                                                                                 |
| --------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Display   | `--font-display`: **Saira** | Headings (`text-h1` … `text-h6`), **every button size** (`text-button-*`), the logo                                   |
| Body / UI | `--font-body`: **Inter**    | Everything else. `body` defaults to Inter, so text without a `text-*` utility no longer falls back to `ui-sans-serif` |

Both families load **once**, from `index.html` (variable fonts, weights 100–900). Do not `@import` them again in CSS.

### Scale

| Utility                                             | Font  | Size                 | Default weight |
| --------------------------------------------------- | ----- | -------------------- | -------------- |
| `text-h1` … `text-h4`                               | Saira | 40 / 32 / 28 / 24 px | 700            |
| `text-h5`                                           | Saira | 20 px                | 500            |
| `text-h6`                                           | Saira | 18 px                | 400            |
| `text-body-xl-strong`                               | Inter | 18 px                | 700            |
| `text-body-l`, `text-body-l-strong`                 | Inter | 16 px                | 400 / 700      |
| `text-body-m`, `text-label-m`                       | Inter | 14 px                | 400            |
| `text-body-s`, `text-body-s-strong`, `text-label-s` | Inter | 12 px                | 400 / 700      |
| `text-button-l` / `text-button-m` / `text-button-s` | Saira | 16 / 14 / 12 px      | 400            |

- The default weight can be changed with `font-medium`, `font-semibold`, `font-bold` next to the utility (the utilities read `--tw-font-weight`). Prefer the `-strong` variants; Figma asks for few variants (Saira Bold + Regular, Inter Regular + Bold).
- `cn()` (`src/utils/cn.ts`) knows every utility above as a font size, so `cn('text-h3', 'text-text')` keeps both.
- Only these class names exist: there is no `text-body-sm` / `text-body-md`.
- Long subtitles break into two short lines rather than one long one.

---

## 4. Component styling

### Radius

| Token / class                        | Value | Use                                                             |
| ------------------------------------ | ----- | --------------------------------------------------------------- |
| `rounded-button` (`--radius-button`) | 8 px  | **Every button**, segmented controls, nav items, dropdown menus |
| `rounded-card` (`--radius-card`)     | 12 px | Cards, panels, kanban columns                                   |
| `rounded-full`                       | —     | Badges, dots, avatars only                                      |

No pill buttons, no one-off `rounded-[Npx]` in shared components.

### Buttons (`atoms/button`)

- Sizes `xs` 24 px, `sm` 32 px, `md` 40 px, `lg` 48 px, all Saira (`text-button-*`), all `rounded-button`.
- **Contained**: fill from the colour token, label `text-on-accent` (white in light, navy in dark on pastel fills).
- **Outlined / text**: border and label in the colour token, tinted `-weaker` hover.
- **Disabled**: `bg-disabled` + `text-text-disabled` (≥ 5:1), no opacity fade. These classes are scoped `disabled:` / `aria-disabled:`, so colours passed through `className` cannot override them. Icons inside a button use `color="inherit"` so they follow the label. **Loading** keeps the colour, dimmed, with a spinner.
- **Focus**: the shared `focus-ring` utility, same for all variants.
- Use the `Button` atom for every action, including links styled as buttons (`<Button asChild><Link …/></Button>`), instead of hand-rolled class strings.

### Focus

Every interactive atom shows a visible keyboard focus: Button, IconAction, LinkButton, NavLink, NavSelector, SwitchButton, the account menu. Buttons, links and nav items use the **`focus-ring`** utility (`tailwind.css`): keyboard-only (`:focus-visible`) 2 px `accent` ring with a 2 px offset; inside tight segmented controls add `focus-visible:ring-offset-1`. Text fields keep their own `focus:` ring so it also shows on click. Ring contrast: 4.93:1 light, 8.37:1 dark.

`NavLink` is a single `<a>` styled through `Button asChild`: never nest a `<button>` inside a link.

### Icons

- One family: **Phosphor** (`react-icons/pi`), weight **regular** (outline) by default. No other icon library: no Font Awesome, no Lucide.
- Name icons in `atoms/icon/icon-map.ts` and render them through `Icon` (or `iconMap.<name>` where a component takes an icon type); do not import a glyph in a feature component. Lint enforces it: `web/.oxlintrc.json` blocks `react-icons`, `lucide-react` and the other icon packages outside `atoms/icon/` and specs. Keep only the keys the app uses; add one when a screen needs it.
- **Fill means selected**: the page you are on in the nav, a favourite note's bookmark. Use `<Icon icon="…" filled />`, with the filled glyph in `filledIconMap`; never a second `…-filled` key. Statuses stay outline: the coloured dot and the word carry them. The only other filled glyphs in `iconMap` are media controls (`mic-on`/`mic-off`, `video`/`video-off`, `speaker`/`speaker-off`, `hang-up`, Tali's `stop`) and the Apple logo (`apple`, the solid apple its guidelines ask for).
- One glyph per idea: a calendar is `PiCalendar` everywhere (the Agenda nav item, the interview status), so the nav's filled form matches its outline.
- Brand logos (GitHub, LinkedIn, Instagram) are Phosphor glyphs too, regular, in `currentColor`. The one exception is the Google G (`google`, from `react-icons/fc`): it stays in colour because connecting a Google account goes through Google's sign-in, whose branding asks for the standard G. Logos are exempt from contrast rules (WCAG 1.4.11); the label next to them carries the meaning.
- Decided on 2026-12-20 (#336, `docs/design/pistes/icones-phosphor/`).

### Icon-only controls

- Every icon-only button has an accessible name (`ariaLabel` on `IconAction`, `aria-label` on `Button`) and a hit area of at least 24×24 px (`IconAction` enforces `min-h-6 min-w-6`; WCAG 2.5.8).
- The logo mark (`LogoSvg`) is decorative next to the "TALKUP" wordmark and named "TalkUp" when it stands alone (`label` prop).
- Looping decoration uses `motion-safe:` so it stops under `prefers-reduced-motion`; carousels do not auto-advance then.

### Inputs and forms

- Boundary `border-border-input`, focus ring `ring-accent`, disabled `bg-disabled text-text-disabled`, placeholder `text-text-weakest`.
- Labels stay visible above fields (`label` prop of `InputMolecule` / `PasswordField`: `text-label-m text-text-weak`, 8 px above the field); placeholders hold **examples** (`you@example.com`, `e.g. camille_dev`), never the label. An optional field says so in its label ("Organization code (optional)"); a rule goes in a hint under the field (`hint` prop of `PasswordField`: `text-label-s text-text-weaker`, linked with `aria-describedby`), never in the placeholder, which gets cut off and disappears on typing. Reference: login and register (Figma A1/A2).
- Errors use `text-error` (`#c8322a` light, `#f4a093` dark): field errors via `FieldErrors` in TanStack forms and the `FieldError` atom elsewhere (icon + `text-body-s`), the form-level server error as `text-label-m text-error` with `role="alert"`. No `text-red-*`: it ignores the theme and drops to 3.2:1 on the dark page.
- Rhythm: 16 px between fields, 32 px before the primary button (`gap-4` + `mt-4` on the button).
- An input with a leading icon (e.g. the CV job link): the input keeps its own border and focus ring and makes room with left padding; the icon is positioned over it, `aria-hidden`.
- Always label controls (`htmlFor` / `id`).
- A checkbox or radio with an explanation sits in a card that is its `<label>`: the whole card is the target. Native box, 20 px, `accent-accent`, named by its first line (reference: `routes/cv-analysis`).
- Dates (reference: `molecules/date-field`, #280): a text field in the order of the app's language (`JJ/MM/AAAA`, `MM/DD/YYYY`, the format as placeholder and as the field's description), a calendar button inside it, and a calendar panel (`atoms/date-calendar`) on the WAI-ARIA date picker dialog pattern, except that the panel is not modal: no `aria-modal`, no focus trap, it closes when Tab leaves it, since it opens inside a menu or a modal already. The calendar button's name holds the current date ("Choose a date, currently …"). Only a whole day with a four-digit year between 1900 and 2100 is saved; errors under the field (`FieldError`). A complete but refused date (31/02) stays on screen with its error and is reported through `onValidityChange`: the form blocks its submit and focuses the field. A pasted ISO date (`2027-08-01`) is read as such. Panel `bg-background` + `border-border-strong`, no shadow; days 36 px, selected day `bg-accent text-on-accent`, today an accent outline, never a fill. Compact triggers (a pill, an icon button) open the same panel with the typed field above the calendar (`DatePickerPanel`). No native `<input type="date">`: it follows the browser's language, not TalkUp's.
- Pick lists attached to a field (reference: `TimeComboBox`, #227) follow the WAI-ARIA combobox pattern: focus stays in the input, the active option is `aria-activedescendant`. Popup `bg-background` with a `border-border-strong` edge (no shadow, it would vanish in dark); options 36 px (`h-9`, `text-body-m text-text`), five visible; active option `surface-raised` + a 3 px accent bar on the left; chosen option semibold with a 16 px accent check, never a tint alone. Times are 24 h in every language, like the agenda.

### Cards and panels

- Light: white or `surface` with a `border` hairline, `rounded-card`.
- Dark: cards inside a raised column are inset wells (`bg-surface-card` → `#111c31`) with a `border` hairline.
- Exception, step cards on a grey track (roadmap path, Figma R1): `bg-surface-card` on `bg-surface-raised`, no hairline; the surface step separates them, like the board columns.
- A path (reference: `organisms/roadmap-path`, #358) runs straight down, never sideways: dots on one line, a card per stop. One stop is "to do now", the only one with an `accent` outline, its body open and the filled button. Done stops get a green dot with a check and say "Ready" in words. Nothing is locked: every stop opens. When a mark closes the button that made it, the focus goes to the next thing to do. Three days or less before the interview, the path's heading speaks of the deadline ("2 days left: start with what matters most") and says what to do first; on the day it leads to the talking points, and no stop is "to do now" any more (without points to go over, the stop to do now stays). Heading, advice and stop to do now name the same thing: a later step that went badly in a simulation comes before the priorities ("go back to what went badly"), and a step that went well but is not marked only asks to be confirmed. Every step stays: nothing is hidden, and no modal or banner.
- What a simulation showed on a step (reference: `molecules/roadmap-step/practice-verdict`, #359) sits inside that step: `success-weaker` or `warning-weaker`, the verdict in words, the candidate's own words, then one piece of advice. The AI never moves a mark: when a verdict contradicts one, the step says so, keeps its check, and offers both answers. The step that went badly becomes the one to do now, except on the day of the interview, when the talking points come first. While the server reads a simulation, a `surface-card` strip with a small spinner says so in the path's heading, and the simulation stop says it too; the strip is the `role="status"` line that then gives the verdicts, the simulation already counts as taken, and no duration is promised. When it gives no verdict, the line says so, and the step being read stays open. The full list of verdicts lives on the simulation's analysis (`simulation-analytics/path-card`).
- Adding an offer, and a first path that is written again after a failure: the wait on the AI says about how long is left, in words and by tens (`useWaitStage`: "About 40 seconds", then "A few more seconds", then "Longer than usual"), never a percentage: nothing measures the progress. It blocks the page only while the page has nothing to show; after that, the wait shows where the result will appear, and says the user may leave. The estimates are in `config/analysis-wait.ts` (decision: `docs/design/pistes/analyse-temps-attente/`, piste B).

### Navigation and shell

- Sidebar: `bg-surface-sidebar border-r border-border`; selected item `bg-surface-sidebar-active`; hover is subtle.
- Selected nav item: the icon switches to its filled variant in `accent` (`Icon filled`, `filledIconMap`); the label keeps `text-active`. Only the page you are on is filled: inside an application, its sub-page (Roadmap, Simulations…) is filled and Applications keeps only its pill (`fillActiveIcon`). 3.89:1 light, 6.03:1 dark on the active pill (≥ 3:1 for an icon). Nav icons are Phosphor, outline when idle (see Icons).
- Integrations live in the profile settings (`/profile`, Integrations tab), never in the nav. A service that is not wired yet shows a neutral "Coming soon" badge, not a button that does nothing.
- "Ask Tali" sits at the top of the nav (`sidebar/AskTali`): bordered, Tali at 24 px and its label; in the rail, Tali alone with the label as its accessible name.
- The "New" banner (`sidebar/NewsBanner`) tells one real thing the app does and opens it where it can be done at once. Opened or closed, it does not come back on this device until another news. Hidden on the page it opens and in the organization view: the news is for candidates.
- Page scroll: every `<main>` of the shell takes `usePageScroll`. A new page opens at the top, Back returns to where the page was, a filter does not move it.
- Skip link (`atoms/skip-link`): the first Tab of a page with a menu before its content shows "Skip to content", a `md` accent button at 16 px from the top left corner, over the app's logo (and the start of the page title beside the icon rail); nothing moves. Enter gives the focus to `<main>` (`MAIN_ID`). Any new `<main>` placed after a menu takes that id. Not in the interview room, nor on the sign-in pages and the signed-out 404, whose content comes first (decision: `docs/design/pistes/lien-evitement/`).
- Icon rail (collapsed nav, 64 px): every link keeps its label as its accessible name.
- From 768 to 1023 px the sidebar starts as its rail and folds again when the window narrows into that range; the user can unfold it. Widening past 1024 px gives back the state it had before, unless the user changed it.
- No "New application" entry in the nav: the page's "Add a job offer" button leads there, and Applications stays lit on that page (`NavItem.activeAlsoOn`, `isNavItemCurrent`).

### Phone shell (below 768 px, `PHONE_QUERY`, backlog M1)

- No sidebar. A top bar (`mobile-nav/MobileTopBar`: logo, search, avatar) and a bottom tab bar (`mobile-nav/MobileTabBar`: the context's nav items, then Tali), `bg-surface-sidebar`, 56 px targets, safe-area padding. The current tab gets an `accent-weak` pill behind its filled icon.
- Inside an application, its pages (Roadmap, Simulations, Analytics) are tabs under the top bar (`mobile-nav/ApplicationTabs`).
- On the roadmap, the first step must come early: the application's title drops to 28 px (`--font-size-h3`, the only title that does), the match score loses its box, and "My notes" and "Sources" go under the path.
- The org view switch and the "New" banner move into the avatar menu (`UserProfileSwitcher placement="down"`, `menuTop`).
- The Tali tab opens the panel full screen; the bars behind it go `inert`.
- A page may lend the tab bar one action (`useTabBarActionStore`), shown astride its top edge and cleared when the page leaves. Only Applications does ("Add a job offer"), once an application exists.
- Applications on a phone: the board becomes a three-step track (Sent → Interview → Answer, `molecules/application-track`) over one list. Answer merges accepted and rejected and groups its cards by outcome: a departure from Figma M1's four status tabs, chosen in `docs/design/pistes/m1-mobile-bis`. No drag on phones; the view switch is hidden. Each card shows a mini track.
- Above the list, while it is not filtered, a next-step card (`molecules/next-step-card`): the next interview within 14 days, otherwise the oldest application sent 7 or more days ago with no interview, otherwise nothing.
- Motion (`rise-in`, `track-pop`, `indicator-in`, `bar-action-in` in `tailwind.css`) only behind `motion-safe:`.

### Applications board (`organisms/applications-kanban`)

- An application card: its name (two lines at most) is a button that opens the application.
- The whole card drags with a pointer, name included. The keyboard drags it from the handle at the bottom right (`drag-handle`, 24 px), one column per arrow. Neither exists on a phone, where the menu moves the card.
- Moving a card to Interview without a date asks for the date, on every width (`organisms/interview-date-dialog`, `docs/design/pistes/candidatures-date-entretien`, piste B). Without one, the card carries "Add the interview date" instead of saying that nothing is planned.
- An empty column is a plain line of text: its dashed drop zone shows only while a card is dragged.

### Interview room (`organisms/simulation-briefing`, `simulation-workspace`)

- The simulation routes have no sidebar and no Tali: the briefing and the room take the whole window (`h-dvh`).
- Choosing the recruiter: four equal cards, the random one last (one row from `lg`, two columns from `sm`, one below).
- Briefing: three numbered cards (microphone, optional camera, how it goes) beside the recruiter card. The start button waits for the microphone.
- Microphone card: one line says whether the candidate is heard ("We hear you well.") or, after 6 s of silence, what to check, in `text-warning`. It never blocks the start. Under the level, the name of the microphone in use, as a select when there are several; the choice is kept on the browser and used by the room (decision: `docs/design/pistes/simulation-preparer-salle/`).
- Below `lg`, the main action of these two pages stays at the bottom of the screen (`atoms/sticky-action`), and the page scrolls with a matching `scroll-padding` so the bar never hides the focus. Each step opens at its top, and its buttons are at least 44 px high.
- The 3D recruiter (5 to 14 MB) downloads as soon as a recruiter is chosen, while the candidate prepares; the room joins that download. Nothing is downloaded early with `Save-Data` or without WebGL.
- Room: top bar (title, step track, time left), recruiter tile with the self-view, control bar. Controls are 48 px; a muted device is filled `night-danger`; "Leave" is labelled and alone on the right.
- Transcript, notes, cheat sheet and speech analysis live in a 360 px side panel that pushes the stage. Below `lg` it lies over the header and the video, and leaves the captions, the turn line and the control bar in sight.
- The cheat sheet (« Repères » / "Prep", `interview-cheat-sheet`) shows, read-only, what the candidate prepared: notes on the application and talking points not hidden, then, folded, the notes of past simulations (dated: they share one title), the CV and the offer. It never asks for a missing preparation path, which would be generated. A note keeps its text and structure, not its links, images, colours or sizes (`utils/noteHtml.ts`): nothing in it leaves the room. A request that fails says so, with "Retry"; a CV or an offer that cannot be read says so. Neither hides the rest (decision: `docs/design/pistes/simulation-reperes/`).
- The candidate's answer shows in the transcript as soon as it is transcribed. Until the reply arrives, or the turn line says that none came, a "Preparing a reply…" line holds its place (decision: `docs/design/pistes/simulation-recruteur-reflechit/`).
- Captions (« Sous-titres », `simulation-caption`, decision: `docs/design/pistes/simulation-sous-titres/`) are off until the candidate turns them on with the button in the corner of the video (40 px, `on-media` border when on, like the bar's open buttons; the bar has no room left on a phone); the choice is kept for the next interviews. Between the video and the turn line, they show the sentence the recruiter is saying, word by word, then the recruiter's question while the candidate answers. They hold room for two lines (three on a phone), not to resize the video at every sentence; a longer sentence takes the room it needs.
- One line between the video and the control bar says whose turn it is (`simulation-turn-indicator`, decision: `docs/design/pistes/simulation-tour-de-parole/`): recruiter speaking (or saying goodbye, with no "you're next"), candidate's turn, reply being prepared (from the moment the answer leaves), reply late (10 s) or stuck (40 s, with what to do), connection coming back (then the answer to repeat, when it was lost, or its reply), or still lost after 10 s, with a "Reconnect" button. The room goes on retrying by itself for as long as it is open; a lost connection raises no toast. With the microphone off, no turn invites the candidate to speak. It keeps to two lines on a phone and one from `sm` up, not to resize the video. It is white, the only light block of the room, only when the candidate can speak, and `night-danger` with a button when their microphone is off. Once the call is live, it is the room's one `role="status"` region. The microphone button never changes on its own: it shows the candidate's choice, not the turn.
- The microphone listens, and the time left runs, from the recruiter's greeting on, not from the connection. When the service says that no greeting will come, both stay stopped and the line says to leave and start again. The green frame of the self-view shows only while the app listens.
- Time left counts down from 15:00, turns into a warning badge at 2:00 and into "Time's up" at 0:00. Nothing is cut.
- Leaving asks first (`simulation-exit-dialog`): the focus starts on "Keep going" and Escape keeps going.
- `simulation-exit-dialog` is the model for an accessible modal: rendered in a portal on `body`; `role="dialog"`, `aria-modal`, labelled and described; initial focus on the safe choice; Tab trapped inside; Escape cancels; focus returns to the opener on close; while the action runs, the confirming button shows `loading` and the safe one is disabled. The keyboard side comes from `useModalFocus` when the component is mounted only while open, or from `<ModalFocus>` inside the dialog when it stays mounted (`isOpen`). A dialog that opens another one drops its own `ModalFocus` meanwhile (`event-modal`). A form starts on its first field when that field is required (`event-modal`), and on the dialog's heading when it is optional (`invite-create-modal`): a phone's keyboard would cover the form for nothing.

### Agenda (`routes/agenda.tsx`)

- The page keeps the calendar people know, in order (decision: `docs/design/pistes/agenda-lisible/`). The period on screen is the title; arrows, Today and the creation of an event sit with it. The grid, the list and the small calendar start on Monday in every language; the date picker of the form follows the language, as everywhere (`atoms/date-calendar`).
- On a phone the week is always a list, a row per day (`organisms/calendar-list`), and the title unfolds the month. The choice of views is not offered there, and the one made on a wider screen is kept. In the list, a past day with nothing on it is left out, and every day has its own "+", never behind a hover.
- The room the nav and Tali leave (`@container`), not the window, sets the page: the margins and the grey frame from 42rem, two columns from 64rem; below, the column goes under the calendar. The column says first what comes next, once the events and the interviews are both known, then the month (a dot per busy day), then the private link.
- An event that goes past midnight shows above the hours, with the hour it starts, or ends once in the next period; the list and the small calendar have it on both days.
- The hours open on 8:00, on the first event if it is earlier, or low enough to show the present hour, or the first event of a period that only has late ones, which wins (`hooks/calendar/useOpeningHour`); after that the scroll is the person's.
- The interviews dated on the applications show there as whole days, `bg-accent` in the grid: the only solid blocks. They lead to the application, where their date is changed; they do not move on the grid, and never show an hour, since only the day is known ("No time set").
- An event saved from its form, or opened from Tali's receipt or the "next event" card, is brought into view, whatever its week, focused, with an accent edge that fades in 4 s (`agenda-revealed`), and a status names it. Not after a drag: it is under the pointer; nor once the person went to another page, week or form while it was being saved.

### Agenda outside TalkUp (`organisms/agenda-share-dialog`)

- One private link, for the person alone: it shows their agenda in Google, Apple or Outlook. It opens the whole agenda, so the copy never suggests sending it; sharing one event is done from their own calendar. Two entries open the same dialog: "Add to my calendar" in the header and the column card (decision: `docs/design/pistes/agenda-lien-calendrier/`).
- Nothing leaves TalkUp until "Create the link", and the dialog says first what the link shows and what it never does.
- No "connected" state: TalkUp cannot know it. The dialog says when the link was last opened, by a calendar or a person.
- Changing or deleting the link cuts off whoever follows it: a second press confirms, in place, with the focus on "Keep the link". While it runs, the dialog cannot be closed, so that a failure is always said.
- What every sharing dialog has in common (frame, loading and failure, copying the link, asking twice) is in `molecules/share-dialog`, over `hooks/share/useShareLink`.
- `hooks/ui/useModalFocus` holds the keyboard side of a modal (first focus, Tab, Escape, focus back to the opener); `simulation-exit-dialog` uses it too.

### A note, and a note outside TalkUp (`routes/notes/$noteId`, `organisms/note-share-dialog`, `routes/shared-note`)

- One sheet: back and actions, title, state, then the text. The page scrolls, not the sheet, and the tools stay at the top. On a phone the text takes the whole width, without the tinted frame, and the toolbar keeps lists and undo; the rest is under "More options" (decision: `docs/design/pistes/notes-partage/`).
- Back leads to the list the note was opened from: the application and the kind follow in the address. Escape goes to the same place, unless something is open over the note.
- Typing shows "Saving…", never a warning: it is saved within a second.
- Leaving (back link or Escape) saves first, so that the list is up to date. When the save fails or takes more than 4 s, the person stays and is told; leaving a second time, once there was time to read, goes through (`useLeaveNote`).
- "Share" offers a link to read and a copy to paste. The dialog says who can read the note before the link exists; once it does, the button says "Shared", in words on a phone too.
- The public page shows text and structure only (`utils/sharedNoteHtml.ts`): the author's colours, fonts, sizes and alignment are dropped, for safety and for the dark theme. It says that TalkUp does not check the content, offers to report it, and is not indexed.
- The link's secret comes after the `#`, which the browser keeps to itself. Never read or send that address in an analytics event.
- Editor and public page share `rich-text-editor.css`: headings 24 / 20 / 18 px, checklists with the box beside a text that wraps in its own column.

### Analysis of a simulation (`organisms/simulation-analytics`)

- Each tab underlines in the answer only the words it lists under it: the strengths (`success`) in "What worked", the filler words and tics (`warning`) in "To work on". The list starts with the same mark, so the colour never stands alone (decision: `docs/design/pistes/gestes-sans-reponse/`).

### Tali's panel (`organisms/chatbot/ChatWidget`)

- From `lg` (1024 px), Tali is a third column of the shell, `27rem` (432 px) wide, that **pushes** the page instead of covering it. While it is open the nav folds into its rail (and gets its own state back on close, unless the user changed it meanwhile), and the page sits in a bordered window: `my-2`, `rounded-card` (12 px), `border-border`, on the `surface-sidebar` shell.
- Below `lg` it slides over the page from the right, 432 px wide, full width on a phone.
- Open, close and push animate together in 240 ms `ease-out`; none under reduced motion.
- The header hides Tali with a double chevron (`caret-double-right`, "Hide Tali" / "Masquer Tali"), not a cross: the panel moves aside, the conversation stays.
- No floating button and no overlay on desktop. Escape closes Tali only from inside it; focus goes to the field on open and back to "Ask Tali" on close. The conversation is kept between two openings.
- Pistes and decision: `docs/design/pistes/tali-panneau/`.

### Tali's composer (`organisms/tali/TaliComposer`, `TaliContextRow`, `TaliAddMenu`)

- The field is a card: `rounded-card`, `p-3`, `border-border-input` on `background` (3:1 like any field), an accent ring while the field has focus. The textarea inside has no border of its own; a click anywhere in the card goes to it.
- Two lines at rest, up to eight before it scrolls. Enter sends and Shift+Enter starts a new line; on a touch screen (`pointer: coarse`), Enter starts a new line and the button sends.
- Arrow up in the empty field brings back the last message sent, then the ones before it; arrow down comes forward (`hooks/tali/useMessageRecall`). A draft, or a recalled message once edited, keeps its arrows for the caret.
- Send: `Button` `circled`, `accent`, 40 px on a phone and 32 px from `sm`, standard disabled colours while there is nothing to send. While Tali answers in the conversation on screen, it becomes Stop (`stop` icon, "Stop the answer"); in another conversation it stays disabled until the answer ends. The field stays enabled.
- Welcome suggestions are whole questions, and a click sends one (`docs/design/pistes/tali-suggestion-envoie/`, piste A): 40 px rows, `border-border-strong` on `background`, the send button's `arrow-up` (16 px, `text-weaker`, `accent` on hover and focus) at their end, named "Send: …" / « Envoyer : … ». The suggestion goes alone with « Tali lit »: a draft and its files stay in the card for the user's own message. While sending waits (an answer being written, « Tali lit » past six) they are `aria-disabled`: text and arrow in `text-disabled` (6.2:1 light, 6.8:1 dark), no opacity fade, no hover, described by the reason; in another conversation, a 12 px line says Tali is finishing an answer there. Refused before Tali answers, the suggestion lands in the field if it is empty. After a click the focus goes to the field, or to the panel on a touch screen (`pointer: coarse`), where the field would open the keyboard over the answer.
- « Tali lit » / "Tali reads": a labelled list above the card, of 28 px removable chips (32 px on a phone; `surface-raised`, `rounded-button`), one per element sent: what the page designates first ("Application · Qonto", "Simulation · Qonto", "Notes · Qonto", "My agenda", "All my notes", "This note"), then the documents added with « + », six elements at most (what one message sends; the count is the chips shown). Every chip removes its element ("Stop using…"); a page's chip removed comes back on another page. The welcome's suggestions about an application stay while a chip carries it (the application, its notes or its simulation), and turn generic otherwise. Hidden when Tali reads nothing; no "Add" chip at its end. The chips wrap; a name too long for the panel is cut with an ellipsis (full name in `title`), the remove button stays in view. Added documents stay for the next questions and go with a new conversation.
- « + » ("Add a document"): a `text` `neutral` square button at the bottom left of the card, 32 px (40 px on a phone), `surface-raised` while its menu is open.
- « Ajouter », the menu (`TaliAddMenu`): above the card, as wide as it (`inset-x-4`), 452 px high at most then it scrolls; `background`, `border-border-strong`, `rounded-card`, `shadow-lg`. Read from `GET /tali/context-sources` only when it opens, 20 rows a page. The CV under "Your profile", then one group per application, the nearest interview first, its heading in 12 px `text-weaker` (company in `text-weak`, then "interview Thu, Dec 17, 2:00 PM" when it is to come). Rows are `menuitemcheckbox`, 40 px (48 px on a phone): 18 px icon, the kind ("The whole application", "Offer", "Notes", "Simulation") and a 12 px meta line; a check in `text-link` once added.
- The menu stays open while rows are toggled. Arrows, Home, End move; Enter or Space toggles; Escape closes it and gives the focus back to « + » (Escape in a filled filter empties it first); Tab closes it and goes to the field; a click outside closes it. From 8 rows a 36 px filter (44 px and 16 px text on a phone) sits on top; a letter typed on a row goes into it.
- More than one page: "Show more" at the bottom loads the next page and focuses its first row. At six elements, "Tali reads 6 items at most…" on top (`surface-raised`) and the other rows dim to `text-disabled` (`aria-disabled`). On an application already in « Tali lit », its offer says "Already in the application" and cannot be added. A row the page already sends is checked and unchecks like any other (a simulation the page names by its application too), its chip going with it.
- States: placeholder rows while loading; an error row with Retry; nothing at all, a title, a line and links to the CV analysis and the applications; the CV alone, a note saying where the applications will appear. "Upload a file" closes the menu, after a rule: the formats and the limit as its meta line ("PDF, PNG, JPG or WEBP, 10 MB at most"); at three files it dims like a full row.

### Tali's files (`organisms/tali/TaliAttachmentTile`, lot 5)

- Three ways in: "Upload a file" in « + », a file dropped anywhere on the panel, a file pasted in the field. Three files a message; more are left out with a note under the tiles.
- Tiles at the top of the composer card, one per file: 52 px high (56 px on a phone), `rounded-button`, `border-border`; a 36 px icon box (PDF or image, a spinner while busy, a warning in error), the name (cut with an ellipsis) and a 12 px line: the upload with a 3 px `accent` progress bar, "Reading…", "Tali is describing the image…", then what was read ("PDF, 4 pages", "Image: only its text was read", "…, partly read") or why it was refused, in `text-error` with an `error` border. × through `IconAction` (28 px, 40 px on a phone). Send waits while a file is read; a file in error is not sent and does not block.
- A sent question shows its files as tiles above its bubble, right-aligned, 220 px wide, on `surface-sidebar`, without ×.
- « Tali lit » also lists the conversation's files (the 10 most recent): `accent-weaker` chips ringed in `accent`, no ×, not counted in the six, followed by one 12 px line, "Tali can read these files again if your question needs it."
- The drop zone covers the panel while a file is dragged over it: `surface-sidebar` at 95 %, 8 px inside its edges, a 2 px dashed `accent` border (not `border-input` as a form's drop zone: it has to read over the whole conversation), the upload icon, "Drop your files here" and the limits.
- Pistes and decision: `docs/design/pistes/tali-fenetre/`, `docs/design/pistes/tali-ajouter/` (« Ajouter » of piste A, status of piste B).

### Tali's answers (`organisms/tali/TaliAssistantMessage`)

- No bubble: the 24 px avatar beside the text, the user's question alone in a bubble. Before the first word, the avatar talks and "Tali is writing…" stands in.
- While Tali reads with its tools, one 12 px `text-weaker` line says what it reads ("Reading the Qonto application…") in place of "Tali is writing…", or below the text already written; it changes at each read and goes when the next text arrives.
- Once the answer has ended, one sentence above Copy names what Tali read with its tools: "Based on the Qonto application, your Qonto notes and your applications." (12 px `text-weaker`, a check icon; four reads named, then "and 2 others"), and one line per failed read, "Tali couldn't read the Alan application." (warning icon in `text-error`). Built from the noun forms under `chat.tools.*` (`services/tali/labels.ts` maps the server's keys; an unknown key reads "your documents"), joined by i18next's `list` formatter, and rebuilt from the `tool` messages after a reload. The chips added by hand are not named: they stay in « Tali lit ».
- Markdown, rendered by `utils/taliMarkdown.ts` and sanitised with DOMPurify (closed tag list, `href` only): headings drop to `h3`/`h4`, only app paths stay links (routed in place), an external link becomes its label and domain. Styles in `styles/tali-answer.css`, from the tokens.
- While it streams, finished paragraphs are rendered and the one being written stays plain text, so half a list or a link never flashes.
- Below an ended answer: Copy and Try again (28 px `text` icon buttons, Try again on the last answer only), then the time. "Answer stopped." in `text-weaker` after Stop; an error in `text-error`.
- The conversation stays pinned to its bottom while it was there, as an answer streams and as the field grows; scrolled up, it stays put.

### Tali's receipts (`organisms/tali/TaliActionReceipts`, lot 7)

- What an answer changed (`docs/design/pistes/tali-recus/`, piste A with one card per object from C): under the answer's text, one card per object (`rounded-card`, `border-border`, 12 / 16 px padding, 8 px between cards, `background` while something is left to do, transparent once settled), one row per change, each with its own buttons. Two changes to one application (name and interview date) share its card.
- A row: a 16 px state icon and a 14 px semibold title, then the detail in 14 px `text-weak` and a 12 px `text-weaker` line. Done: check and title in `success` ("Application renamed"), Undo for 24 h. Pending: `accent` arrow, a question ("Rename the application?", "Add to your agenda?"), "Pending until tomorrow 2:32 PM." (today, tomorrow or a date, in the user's language), Confirm (`accent`) and Cancel (`outlined neutral`), plus Edit on an event. Cancelled, expired, failed and undone: `text-weak` title with its icon (times, clock, warning in `error`, undo) and one line saying what happened; no buttons, no retry. Past its 24 h, a done change says so instead of Undo; an Undo refused because the user changed the object since keeps the change and says why, in `warning`.
- In French, Cancel and Undo both read « Annuler »; their accessible names differ (« Refuser … », « Annuler … »), as do Confirm's, from the action ("Confirm adding to your agenda").
- "View" (link style, 13–14 px semibold `text-link`) opens the object: the application's roadmap, the note, the agenda on the event's week. Beside Tali from `lg`; below, it closes Tali and the object keeps its border on that page. Buttons are 32 px, 40 px on a phone. After a decision, focus goes to the row's title.
- Edit on a proposed event opens the agenda's own form (`event-modal`, rendered into `body` from Tali's panel), filled with Tali's proposal, without Delete. Saved, the event goes through the agenda and Tali's proposal is cancelled ("Saved with your changes"); closed, nothing changes. The form has no "all day": an all-day proposal opens at 9:00–10:00.
- In the page, an object Tali changed (application card, table row and title, note card and page, agenda event) gets an accent border while Tali is open on that conversation: `tali-changed` (its 1 px border turned `accent` and a 1 px ring), `tali-changed-ring` (2 px ring, no border) or `tali-changed-inset` (rows, clipped boxes), with « Modifiée par Tali » / "Changed by Tali" ("Created by", "Added by") in 12 px semibold `text-link` with a pencil, so colour is not the only cue. A ring widens and fades once in 600 ms when it appears, not under reduced motion. Not on a pending change; gone on Undo, a new conversation or closing Tali.

### Tali's conversations (`organisms/tali/TaliResume`, `TaliConversationList`)

- The welcome offers « Reprendre une conversation » / "Continue a conversation": the three most recent, as rows (not buttons like the suggestions), and "All history". No section without a conversation.
- "New conversation" (`compose` icon) in the header, except on the welcome. The history replaces the conversation in the panel, with a way back in its header.
- History: groups Today / Yesterday / Previous 7 days / Previous 30 days (nothing is kept longer), the open conversation in `accent-weaker`, titles on two lines, then the time (with the weekday or the date past yesterday).
- Delete in each row, shown on hover or focus with a pointer and always on touch; confirmation inside the row (Cancel focused, Escape cancels). Clear history at the bottom, with how long Tali keeps a conversation. A conversation Tali is answering in shows "Tali is answering…" and Stop, and cannot be deleted until the answer ends.
- Pistes and decision: `docs/design/pistes/tali-historique/`.

### Tali's avatar (`atoms/tali-avatar`)

- Three sizes, each drawn on its own: 56 (welcome), 32 (panel header), 24 (beside a message, "Ask Tali"). No other size; the cheeks are dropped at 24.
- `accent` tile, `on-accent` face: it follows the theme and the organization view through the tokens, never a hex.
- Decorative (`aria-hidden`): the text around it names Tali. Its name is `TALI_NAME`, not a locale key.
- At most one avatar per screen moves on its own (`idle`); the others only react to a state change. Under reduced motion it changes face without moving.
- Pistes and decision: `docs/design/pistes/tali-avatar-accueil/`.

### Illustrations (`atoms/illustration`, `molecules/empty-state`)

- For emotional moments: an empty screen, a blocker, a success, the four steps of the landing, the side panel of the auth pages. Controls (upload, delete, filter) keep an `Icon`.
- Drawings of the Figma kit in `web/src/assets/illustrations/`, 120 px on a page, 96 px in a card, 160 px on the side panel of the auth pages (`bubbles`). They keep their own colours (they are pictures, not UI), and are decorative (`alt=""`): the title next to them carries the meaning.
- One drawing serves both themes. Two exceptions: `micro` has a dark version with a glow, and `cv` gets a thin edge in light, where its white sheet is lost on white.
- On the landing, the drawings replace the 1-4 numerals of the four steps. A line links them, because the order matters: down the page below `lg` (72 px drawings), across it above (96 px).
- "Nothing yet" and "nothing matches" take different drawings (`note`, `note-search`) in the same layout, so nothing moves when a filter changes. The button follows: contained accent to create, outlined neutral to go back to the full list (`actionCreates={false}`).
- Two states stay without a drawing on purpose: the applications search or filter with no match (it lists what each filter costs, over a board or a table), and a roadmap whose generation failed (a retry, not a beginning).
- `note-search` and `path` are not in the Figma file: they were drawn with the kit's shapes and colours. `path` replaces the kit's hill and flag, which read as a golf course.
- Pistes and decisions: `docs/design/pistes/kit-illustrations/`, `docs/design/pistes/landing-illustree/` (landing), `docs/design/pistes/connexion-illustration/` (auth pages).

### Atomic design

Shared UI lives under `src/components/` in **atoms → molecules → organisms**. Prefer extending existing pieces before adding parallel patterns.

---

## 5. Layout and spacing

- **Base unit**: 4 px / 8 px grid (Tailwind spacing scale).
- **Forms**: 16 px between fields, 32 px before the primary CTA.
- **Dense lists / tables**: 40 px rows.
- More air above page titles than between sections.
- **Max width**: centred content where it matches existing routes; dashboards are full-width with an internal max-width for readability.

---

## 6. Depth and elevation

- **Light**: flat surfaces with borders; a light shadow only on menus, modals and dropdowns.
- **Dark**: elevation by lightness steps (section 1); shadows do not read on navy.
- **No offset shadows.** The hero mock of the landing sits on a soft `accent` halo with no offset (Figma L1). In dark, the statement of the problem band glows (12 px, `text` at 25 %): the only text glow of the product, never on a button. The `micro` drawing carries its own glow in dark. Pistes and decision: `docs/design/pistes/landing-sombre/`.

---

## 7. Do's and don'ts

### Do

- Use `tailwind.css` tokens for colours, fonts, radii and states, in both themes.
- Measure contrast for any new text/background pair (≥ 4.5:1 text, ≥ 3:1 input boundaries and focus rings).
- Use `text-on-accent` on coloured fills and `text-on-media` over media.
- Check light, dark **and** organization view for persistent UI.

### Don't

- Don't hardcode hex where a token exists, or use the raw Tailwind palette (`gray-400`, …).
- Don't reach for `dark:` first: semantic tokens already flip. Use it only when no single token gives the wanted result in both themes (a stroke width, an opacity, a different token per theme). It follows the app's `.dark` class, never the computer's setting (`@custom-variant dark` in `tailwind.css`); don't write `@media (prefers-color-scheme)`.
- Don't use `text-white` as "white on a fill" (it flips in dark).
- Don't fade disabled controls with `opacity-50`: use the disabled tokens.
- Don't use green for anything but success, or accent for non-interactive labels.
- Don't add fonts other than Saira and Inter, or load them from CSS.
- Don't use pill buttons or one-off radii.

---

## 8. Responsive behavior

Follow patterns already used in the app (TanStack Router layouts, existing breakpoints). Touch targets ≥ 44 px where possible. Breakpoints for the shell: below 768 px the phone shell (§ Phone shell), 768–1023 px the sidebar starts as its rail, from 1024 px the full sidebar and Tali's pushing column.

---

## 9. Agent prompt guide

### Quick token reference

- Page `bg-background`; soft section `bg-surface`; column `bg-surface-raised`; card in a column `bg-surface-card`.
- Text `text-text`, secondary `text-text-weaker`, quiet `text-text-weakest`.
- Action `bg-accent text-on-accent`; link `text-text-link`; accent text on a tint `text-accent-hover`.
- Border `border-border`; input `border-border-input`.
- Headings `text-h*` (Saira); body `text-body-*` (Inter); buttons `text-button-*` (Saira).
- Radius `rounded-button` / `rounded-card`.

### Example prompts

- _"Settings card: `bg-surface border border-border rounded-card`. Title `text-h5 text-text`, body `text-body-m text-text-weaker`. Primary `Button` (contained, accent)."_
- _"Form row: label `text-label-m text-text-idle`, use `BaseInput` (`border-border-input`, `focus:ring-2 ring-accent`), 16 px between rows, 32 px before the submit button."_
- _"Kanban column: `bg-surface-raised rounded-card p-3`; cards `bg-surface-card border border-border rounded-card`; status dot `bg-success` (pastel in dark)."_

### Iteration checklist

1. Read `tailwind.css` for current values; check `docs/design/figma-backlog.md` if the screen has a Figma decision pending.
2. Semantic tokens only.
3. Verify light, dark and org view; measure contrast.
4. Keyboard-tab through new controls: focus ring visible.
5. Reuse atoms/molecules/organisms.

---

## 10. Relation to external inspiration

Earlier drafts referenced ElevenLabs-style marketing aesthetics (warm stone, Waldenburg, extreme pill buttons, layered shadows). **That is not the TalkUp baseline.** Borrow ideas (clarity, whitespace, hierarchy) only as long as colours, fonts and tokens stay consistent with this file and `src/styles/tailwind.css`.
