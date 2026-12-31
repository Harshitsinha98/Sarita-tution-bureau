import {
  Instrument_Serif,
  Noto_Sans_Devanagari,
  Plus_Jakarta_Sans,
  Tiro_Devanagari_Hindi,
} from "next/font/google";

// Self-hosted at build time by next/font (no request to Google from the user's phone).
export const latinFont = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-latin",
  display: "swap",
});

export const devanagariFont = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  variable: "--font-deva",
  display: "swap",
});

// Display serif for homepage headings: Instrument Serif for Latin, Tiro Devanagari Hindi for Hindi.
export const displayLatinFont = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-display-latin",
  display: "swap",
});

export const displayDevanagariFont = Tiro_Devanagari_Hindi({
  subsets: ["devanagari"],
  weight: "400",
  variable: "--font-display-deva",
  display: "swap",
});
