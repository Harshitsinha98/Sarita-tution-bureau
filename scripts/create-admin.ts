/**
 * Creates (or promotes) a staff account. Optional: you can also do this from the Supabase
 * dashboard, see README "Create the first admin".
 *
 *   ADMIN_INITIAL_PASSWORD='...' npm run admin:create -- --email you@example.com --name "Harshit" --role admin
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local / .env.
 * The password is taken from an environment variable so it never appears in shell history output.
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

config({ path: ".env.local" });
config();

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const input = z
  .object({
    email: z.email(),
    name: z.string().min(1).max(120),
    role: z.enum(["admin", "ops"]),
    password: z
      .string()
      .min(12, "ADMIN_INITIAL_PASSWORD must be at least 12 characters")
      .regex(/[a-z]/, "needs a lowercase letter")
      .regex(/[A-Z]/, "needs an uppercase letter")
      .regex(/\d/, "needs a digit"),
    url: z.url(),
    serviceKey: z.string().min(1),
  })
  .safeParse({
    email: arg("email"),
    name: arg("name"),
    role: arg("role") ?? "admin",
    password: process.env.ADMIN_INITIAL_PASSWORD,
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });

if (!input.success) {
  console.error("Invalid input:", input.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  process.exit(1);
}

const { email, name, role, password, url, serviceKey } = input.data;
const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: created, error } = await supabase.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  app_metadata: { role },
  user_metadata: { full_name: name },
});

let userId = created?.user?.id;
if (error) {
  // Already exists: look the user up and promote.
  const { data: list, error: listError } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  if (listError) throw listError;
  userId = list.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id;
  if (!userId) {
    console.error(`Could not create user: ${error.message}`);
    process.exit(1);
  }
  await supabase.auth.admin.updateUserById(userId, { app_metadata: { role } });
}

const { error: profileError } = await supabase
  .from("profiles")
  .update({ role, full_name: name, email, is_active: true })
  .eq("id", userId!);
if (profileError) {
  console.error(`Could not update profile: ${profileError.message}`);
  process.exit(1);
}

console.log(`Staff account ready: ${email} (${role})`);
