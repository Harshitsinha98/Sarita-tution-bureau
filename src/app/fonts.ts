import { Noto_Sans_Devanagari, Plus_Jakarta_Sans } from "next/font/google";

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
