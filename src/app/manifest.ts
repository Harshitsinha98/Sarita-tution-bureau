import type { MetadataRoute } from "next";
import hi from "../../messages/hi.json";

// One manifest for the installed app. Hindi is the default language, so its copy is used.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: hi.common.brand,
    short_name: hi.meta.appName,
    description: hi.meta.appDescription,
    lang: "hi",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f7fb",
    theme_color: "#5a45ee",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
