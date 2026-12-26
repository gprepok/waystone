# Waystone design system: Arcane Night

Dark-only for now. Midnight surfaces, violet light, and ember reserved for the moments that matter. The source is `packages/ui`. The live reference is the **Design system** page in the app (`/design`).

## Principles
1. **Calm by default, spectacular on purpose.** Everyday screens (sheets, lists, forms) stay quiet and fast. Effects are saved for *moments*: critical points in play.
2. **Readable over long sessions.** Body text uses `ink` or `muted` on opaque surfaces. Glow is for edges, focus and accents, never behind paragraphs.
3. **Tokens only.** Components use the tokens below and never raw colours, so a future light theme or campaign mood can swap the palette in one place.
4. **Every word is translatable.** `packages/ui` components take text as props, and the app passes `t(...)` strings.
5. **Performance is a feature.** See PLANNING.md §8.2. The starfield repaints at 24 fps and pauses when hidden, and moments cost nothing until triggered.

## Tokens (`packages/ui/src/styles/tokens.css`)
| Group | Tokens | Use |
|---|---|---|
| Surfaces | `abyss` → `night` → `surface` → `raised`, `overlay` | App background → page → cards → menus/hover; dialog backdrop |
| Lines | `line`, `line-strong` | Dividers, borders; inputs and emphasised borders |
| Text | `ink`, `muted`, `faint` | Primary, secondary, placeholder/disabled (never body text) |
| Accents | `arcane` (+ `-strong`, `-deep`, `-ink`), `ember` (+ `-ink`) | Primary actions, focus, selection; ember for highlights and critical moments |
| Semantic | `success`, `warning`, `danger` | Status only, never decoration |
| Type | `font-display` (Marcellus SC), `font-sans` (Alegreya Sans), `font-mono` (JetBrains Mono) | Headings; body; numbers and stats (always with `.tabular`) |
| Shape | `rounded-sm/md/lg/xl` (6/10/14/18 px) | Controls / buttons / cards / dialogs |
| Depth | `shadow-panel`, `shadow-glow-sm`, `shadow-glow`, `shadow-lift`, `shadow-ember` | Cards; focus; primary buttons; hovered interactive cards; critical highlights |
| Motion | `--dur-fast/base/slow/moment` (120/200/320/650 ms), `ease-out-soft`, `ease-spring`, `ease-in-soft` | UI transitions; pops and stamps; exits |
| Density | `--spacing` (0.25rem, compact 0.2rem) | All spacing utilities scale with it via `data-density` on `<html>` |

Fonts are bundled (offline), Latin and Latin Extended subsets only. Add subsets in `styles/index.css` when adding a locale that needs them.

## Components (`packages/ui/src/components`)
`Button` (primary/secondary/ghost/danger; sm/md/icon), `Card` (`interactive` lifts and glows), `Badge` (tones), `TextField` (label, hint, error, with accessible descriptions), `Dialog`, `Tooltip` (+ `TooltipProvider`), `Kbd`, `Banner`, `Starfield`, `CommandPalette` (+ `useCommandPaletteShortcut` for Ctrl/Cmd+K).

## Motion rules
- UI transitions use `--dur-fast` or `--dur-base` with `ease-out-soft`. Overlays enter with `.ws-fade` / `.ws-rise`.
- Nothing loops forever except the starfield's twinkle.
- `prefers-reduced-motion` removes transitions and animations app-wide. The starfield draws once.

## Moments (`packages/ui/src/moments`)
Call `playMoment(kind, { origin })` with the element that caused the moment.

| Moment | When | Full effect |
|---|---|---|
| `critical` | Natural 20, critical hit | Ember glow on the origin, ember edge wash, spark burst and rising embers |
| `fumble` | Natural 1 | Origin glow and shake, darkening vignette, ash drifting down |
| `levelUp` | A character gains a level | Rune circle drawing itself around the origin, violet wash, rising motes |
| `triumph` | Character finished, campaign or library created | Violet burst, then an ember burst |

**Effect levels** (Settings → *Effects for critical moments*):
- `full`: everything in the table above.
- `reduced`: only the origin glow. This is the default when the OS asks for reduced motion.
- `off`: nothing.

Moments never carry information that isn't also shown in the UI (the roll result text says "Natural 20").

### Moment ideas for later
- **Killing blow:** the monster's card cracks and dissolves into embers when its HP reaches 0 in the combat tracker.
- **Death saves:** a heartbeat pulse on the character card; three successes restore warmth, three failures fade it to grey.
- **Initiative start:** the combat tracker draws in with a rune line sweeping across the turn order.
- **Spell slot spent:** the slot pip flares and drains; recovering slots on a long rest relights them one by one.
- **Long rest:** the starfield slowly brightens like dawn.
- **Legendary item / rare loot:** a gold shimmer sweeps across the item card.
- **Session start/end:** the campaign banner lights up; the end-of-session summary counts stats up (rolls, damage, foes defeated) from the event log.
- **Campaign milestones:** 10th session, first character death, a TPK.

Each new moment should have a reduced variant (a glow or static highlight) and a clear trigger in the event log, so statistics can count it later.
