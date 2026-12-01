import { describe, expect, it } from "vitest";
import en from "../../messages/en";
import hi from "../../messages/hi";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((acc, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") acc[path] = value;
    else Object.assign(acc, flatten(value, path));
    return acc;
  }, {});
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();

describe("translations", () => {
  const hiFlat = flatten(hi as unknown as Tree);
  const enFlat = flatten(en as unknown as Tree);

  it("Hindi and English have exactly the same keys", () => {
    expect(Object.keys(enFlat).sort()).toEqual(Object.keys(hiFlat).sort());
  });

  it("no translation is empty", () => {
    for (const [key, value] of Object.entries({ ...hiFlat, ...enFlat })) {
      expect(value.trim(), key).not.toBe("");
    }
  });

  it("both languages use the same placeholders", () => {
    for (const key of Object.keys(hiFlat)) {
      expect(placeholders(enFlat[key] ?? ""), key).toEqual(placeholders(hiFlat[key]!));
    }
  });
});
