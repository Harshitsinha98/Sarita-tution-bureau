import { toLocale } from "@/i18n/routing";
import { redirect } from "@/i18n/navigation";
import { homePathForRole } from "@/lib/auth/roles";
import { getCurrentProfile } from "@/lib/auth/session";

// Per-user page: never prerender or cache.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

/** Post-login router: sends each user to their role's dashboard. */
export default async function GoPage({ params }: Props) {
  const locale = toLocale((await params).locale);
  const profile = await getCurrentProfile();
  if (!profile) redirect({ href: "/login", locale });
  else redirect({ href: homePathForRole(profile.role), locale });
}
