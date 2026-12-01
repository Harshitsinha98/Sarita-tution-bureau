import { describe, expect, it } from "vitest";
import { homePathForRole, isRole, protectedAreaForPath, rolesForArea, splitLocalePrefix } from "@/lib/auth/roles";

describe("role routing", () => {
  it("sends each role to its dashboard", () => {
    expect(homePathForRole("admin")).toBe("/admin");
    expect(homePathForRole("ops")).toBe("/admin");
    expect(homePathForRole("teacher")).toBe("/teacher");
    expect(homePathForRole("parent")).toBe("/parent");
  });

  it("lets admin and ops into the admin area only", () => {
    expect(rolesForArea("admin")).toEqual(["admin", "ops"]);
    expect(rolesForArea("teacher")).toEqual(["teacher"]);
    expect(rolesForArea("parent")).toEqual(["parent"]);
  });

  it("recognises valid roles", () => {
    expect(isRole("ops")).toBe(true);
    expect(isRole("superuser")).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
});

describe("protectedAreaForPath", () => {
  it.each([
    ["/admin", "admin"],
    ["/admin/teachers", "admin"],
    ["/en/admin", "admin"],
    ["/teacher", "teacher"],
    ["/en/teacher/today", "teacher"],
    ["/parent", "parent"],
    ["/hi/parent", "parent"],
  ])("%s is protected as %s", (path, area) => {
    expect(protectedAreaForPath(path)).toBe(area);
  });

  it.each(["/", "/en", "/login", "/en/login", "/admin/login", "/en/admin/login", "/request", "/administrator", "/parents"])(
    "%s is public",
    (path) => {
      expect(protectedAreaForPath(path)).toBeNull();
    },
  );
});

describe("splitLocalePrefix", () => {
  it("keeps the English prefix and drops the default Hindi one", () => {
    expect(splitLocalePrefix("/en/parent")).toEqual({ prefix: "/en", path: "/parent" });
    expect(splitLocalePrefix("/en")).toEqual({ prefix: "/en", path: "/" });
    expect(splitLocalePrefix("/hi/parent")).toEqual({ prefix: "", path: "/parent" });
    expect(splitLocalePrefix("/english")).toEqual({ prefix: "", path: "/english" });
  });
});
