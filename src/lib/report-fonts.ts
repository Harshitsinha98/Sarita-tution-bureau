import "server-only";
import { isCloudflareWorkers } from "@/lib/http";

/** Devanagari fonts for the report-card image. The files live in `public/fonts/` (SIL OFL). */
export const REPORT_FONT_FILES = ["NotoSansDevanagari-Regular.ttf", "NotoSansDevanagari-Bold.ttf"] as const;

type FontPair = [regular: ArrayBuffer, bold: ArrayBuffer];
type AssetsBinding = { fetch(input: string): Promise<Response> };

let cached: Promise<FontPair> | null = null;

/**
 * Loads both fonts once per server instance.
 * - Node (Vercel, `next start`): read from disk. `next.config.ts` traces `public/fonts` into the
 *   route's function bundle.
 * - Cloudflare Workers: there is no project file system, so read them from the static-assets
 *   binding (`ASSETS` in wrangler.jsonc).
 */
export function loadReportFonts(): Promise<FontPair> {
  cached ??= (isCloudflareWorkers() ? fromAssets() : fromDisk()).catch((error: unknown) => {
    cached = null; // a failed load must not stick for the life of the instance
    throw error;
  });
  return cached;
}

async function fromDisk(): Promise<FontPair> {
  const { readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const files = await Promise.all(
    REPORT_FONT_FILES.map((name) => readFile(join(process.cwd(), "public/fonts", name))),
  );
  return files.map((file) =>
    file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
  ) as FontPair;
}

async function fromAssets(): Promise<FontPair> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = await getCloudflareContext({ async: true });
  const assets = (env as { ASSETS?: AssetsBinding }).ASSETS;
  if (!assets) throw new Error("ASSETS binding missing (wrangler.jsonc)");
  const files = await Promise.all(
    REPORT_FONT_FILES.map(async (name) => {
      // The host is ignored by the assets binding; only the path matters.
      const response = await assets.fetch(`https://assets.invalid/fonts/${name}`);
      if (!response.ok) throw new Error(`font_${response.status}`);
      return response.arrayBuffer();
    }),
  );
  return files as FontPair;
}
