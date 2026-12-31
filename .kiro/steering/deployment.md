# Deployment (founder preference)

- The site has one fixed address: **https://sarita-tuition-bureau.saritatuition.workers.dev** (Cloudflare Worker `sarita-tuition-bureau`). Every change goes there.
- Do not share preview or version URLs (`<alias>-sarita-tuition-bureau...`, `<version-id>-sarita-tuition-bureau...`) with the founder. Check work locally or in tests, then merge and deploy to the fixed address.
- Flow: branch → PR → CI passes → merge to `main` (no need to ask) → `npm run cf:deploy` from `main` → smoke-test the fixed address (`/api/health`, `/`, `/en`, `/login`, `/request`).
- Vercel (`sarita-tution-bureau.vercel.app`) still deploys `main` automatically until it is switched off. Treat the Cloudflare address as the main one.
