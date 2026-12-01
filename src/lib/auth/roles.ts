export const ROLES = ["admin", "ops", "teacher", "parent"] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES: readonly Role[] = ["admin", "ops"];

export type Area = "admin" | "teacher" | "parent";

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** Locale-less path of the dashboard a role lands on after login. */
export function homePathForRole(role: Role): "/admin" | "/teacher" | "/parent" {
  switch (role) {
    case "admin":
    case "ops":
      return "/admin";
    case "teacher":
      return "/teacher";
    case "parent":
      return "/parent";
  }
}

export function rolesForArea(area: Area): readonly Role[] {
  if (area === "admin") return STAFF_ROLES;
  return [area];
}

/** Locale-less login page for an area. */
export function loginPathForArea(area: Area): "/admin/login" | "/login" {
  return area === "admin" ? "/admin/login" : "/login";
}

/** Splits "/en/teacher/x" into { prefix: "/en", path: "/teacher/x" }. Hindi has no prefix. */
export function splitLocalePrefix(pathname: string): { prefix: "" | "/en"; path: string } {
  if (pathname === "/en" || pathname.startsWith("/en/")) {
    return { prefix: "/en", path: pathname.slice(3) || "/" };
  }
  if (pathname === "/hi" || pathname.startsWith("/hi/")) {
    return { prefix: "", path: pathname.slice(3) || "/" };
  }
  return { prefix: "", path: pathname };
}

/** Which protected area a path belongs to, or null for public pages (including the admin login page). */
export function protectedAreaForPath(pathname: string): Area | null {
  const { path } = splitLocalePrefix(pathname);
  const first = path.split("/")[1] ?? "";
  if (first === "admin") {
    const second = path.split("/")[2];
    return second === "login" ? null : "admin";
  }
  if (first === "teacher" || first === "parent") return first;
  return null;
}
