import type messages from "../../messages/hi.json";
import type { routing } from "@/i18n/routing";

// Makes translation keys type-checked: a missing or misspelled key fails `npm run typecheck`.
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
