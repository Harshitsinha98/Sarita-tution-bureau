# Magic UI components (adapted)

Adapted from [Magic UI](https://magicui.design) (MIT, see `LICENSE.md`). The same components are listed on [21st.dev](https://21st.dev), whose registry needs an account to download code; Magic UI's own public registry was used instead (`https://magicui.design/r/<name>.json`, December 2026).

Changes from the originals:
- `motion` components replaced by `m` so the homepage can load animation code lazily (`LazyMotion` in `src/components/home/HomeMotion.tsx`).
- Colours use this project's tokens; no dark mode; text comes from props (i18n).
- Every animation stops for `prefers-reduced-motion`.

| File | Original |
|---|---|
| `marquee.tsx` | marquee |
| `animated-shiny-text.tsx` | animated-shiny-text |
| `shimmer-link.tsx` | shimmer-button (rendered as a link) |
| `number-ticker.tsx` | number-ticker |
| `border-beam.tsx` | border-beam |
| `magic-card.tsx` | magic-card (gradient mode only) |
| `../home/Reveal.tsx` | blur-fade (rewritten: content stays visible without JavaScript) |

Keyframes live in `src/app/globals.css` (`@theme`).
