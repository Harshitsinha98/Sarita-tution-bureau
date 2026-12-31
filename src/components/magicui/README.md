# Magic UI components (adapted)

Adapted from [Magic UI](https://magicui.design) (MIT, see `LICENSE.md`), via its public registry
(`https://magicui.design/r/<name>.json`, December 2026). The same components are listed on 21st.dev.

| File | Original | Changes |
|---|---|---|
| `number-ticker.tsx` | number-ticker | Server HTML shows the final value; no motion with reduced motion; decimals kept |
| `../home/Reveal.tsx` | blur-fade | Rewritten so content is visible without JavaScript; only content below the screen is animated in |

Both use `m` components so the animation engine loads lazily (`src/components/home/HomeMotion.tsx`).
