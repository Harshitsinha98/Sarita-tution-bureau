// Regenerates the PNG app icons from the brand mark. Run once after changing the logo:
//   node scripts/generate-icons.mjs
// Uses `sharp`, which Next.js already installs for image optimisation.
import { mkdir, readFile } from "node:fs/promises";
import sharp from "sharp";

const svg = await readFile(new URL("../src/app/icon.svg", import.meta.url));
const out = new URL("../public/icons/", import.meta.url);
await mkdir(out, { recursive: true });

// Maskable icons need full-bleed background and the artwork inside the central 80% safe zone.
const maskableSvg = Buffer.from(
  svg
    .toString()
    .replace('<rect width="512" height="512" rx="120" fill="url(#g)"/>', '<rect width="512" height="512" fill="url(#g)"/>')
    .replace(/(<circle[\s\S]*<\/svg>)/, '<g transform="translate(51.2 51.2) scale(0.8)">$1')
    .replace("</svg>", "</g></svg>"),
);

const jobs = [
  { file: "icon-192.png", size: 192, source: svg },
  { file: "icon-512.png", size: 512, source: svg },
  { file: "maskable-512.png", size: 512, source: maskableSvg },
  { file: "../../src/app/apple-icon.png", size: 180, source: maskableSvg },
];

for (const job of jobs) {
  await sharp(job.source).resize(job.size, job.size).png().toFile(new URL(job.file, out).pathname);
  console.log(`wrote public/icons/${job.file}`);
}
