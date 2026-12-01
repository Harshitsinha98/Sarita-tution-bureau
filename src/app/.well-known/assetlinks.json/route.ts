import { NextResponse } from "next/server";

/**
 * Digital Asset Links for the Android app (Trusted Web Activity). Lets the Play Store app open
 * this site full-screen without a browser bar. Set ANDROID_APP_PACKAGE and ANDROID_CERT_SHA256
 * (from Play Console > App integrity > App signing key certificate). See docs/android-app.md.
 */
export function GET() {
  const pkg = process.env.ANDROID_APP_PACKAGE;
  const fingerprints = (process.env.ANDROID_CERT_SHA256 ?? "")
    .split(",")
    .map((f) => f.trim().toUpperCase())
    .filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  const body =
    pkg && fingerprints.length
      ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: fingerprints } }]
      : [];
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
