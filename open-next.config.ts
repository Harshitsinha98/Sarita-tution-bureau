import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Pages with user data are dynamic, so no incremental (ISR) cache is configured.
export default defineCloudflareConfig();
