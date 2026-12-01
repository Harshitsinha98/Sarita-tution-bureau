# Android app (Play Store)

The app is the same website wrapped as a **Trusted Web Activity (TWA)**. It opens full-screen with no browser bar. Every website update reaches the app instantly, so there is nothing to rebuild per feature.

## One-time steps (about 1 hour)

1. Pick the final domain first, if you will use one. Then change `host` and the URLs in `android/twa-manifest.json`. The package id `in.saritatuition.app` can stay.
2. On a computer with Node 18+ and Java 17, run:
   ```bash
   npm i -g @bubblewrap/cli
   cd android
   bubblewrap init --manifest https://<your-domain>/manifest.webmanifest   # accept defaults; it reads twa-manifest.json values
   bubblewrap build                                                       # creates app-release-bundle.aab
   ```
   Keep `android.keystore` and its password safe. You need it for every update. **Never commit it.**
3. In Play Console, create the app and upload `app-release-bundle.aab` (internal testing first).
4. In Play Console, go to **App integrity**. Copy the **SHA-256 certificate fingerprint** of the app signing key.
5. In Vercel, add these environment variables, then redeploy:
   - `ANDROID_APP_PACKAGE=in.saritatuition.app`
   - `ANDROID_CERT_SHA256=<fingerprint>`

   For more than one fingerprint, separate them with commas.
6. Check that `https://<your-domain>/.well-known/assetlinks.json` shows the package and fingerprint. Then open the app. The browser bar should not appear.

## Updating

Website changes need no app update. Rebuild only if you change the app icon, name or domain. To rebuild, bump `appVersionCode` and run `bubblewrap build`.

## Later (optional)

If you ever need native features the web cannot do (for example background location), the same Next.js app can be wrapped with Capacitor. See `PROJECT_SPEC.md` Phase 2.
