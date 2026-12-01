import Link from "next/link";
import hi from "../../messages/hi.json";
import "./globals.css";

// Fallback for URLs outside any locale (rare). Localised 404s live in app/[locale]/not-found.tsx.
export default function GlobalNotFound() {
  return (
    <html lang="hi">
      <body className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <h1 className="text-xl font-bold">{hi.notFound.title}</h1>
          <Link href="/" className="text-brand-700 mt-3 inline-block font-semibold underline">
            {hi.common.backHome}
          </Link>
        </div>
      </body>
    </html>
  );
}
