import { Geist, Noto_Sans_Devanagari, Tiro_Devanagari_Hindi } from "next/font/google";

// Self-hosted at build time by next/font (no request to Google from the user's phone).
// English text everywhere (body and headings): Geist.
export const latinFont = Geist({
  subsets: ["latin"],
  variable: "--font-latin",
  display: "swap",
});

export const devanagariFont = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  variable: "--font-deva",
  display: "swap",
});

// Hindi display serif for homepage headings. English headings use Geist (see globals.css).
export const displayDevanagariFont = Tiro_Devanagari_Hindi({
  subsets: ["devanagari"],
  weight: "400",
  variable: "--font-display-deva",
  display: "swap",
});
