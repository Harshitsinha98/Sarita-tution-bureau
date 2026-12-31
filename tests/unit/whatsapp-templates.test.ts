import { describe, expect, it } from "vitest";
import { templateVariables } from "@/lib/notifications/templates";
import {
  NOTIFICATION_TEMPLATES,
  notificationTemplateDefinitions,
  otpTemplateDefinition,
  toMetaBody,
} from "@/lib/whatsapp/templates";

describe("toMetaBody", () => {
  it("numbers variables in first-appearance order", () => {
    expect(toMetaBody("Hi {a}, fee {b} for {a}. Thanks", ["a", "b"])).toBe(
      "Hi {{1}}, fee {{2}} for {{1}}. Thanks",
    );
  });

  it("adds a brand line when the body would start or end with a variable", () => {
    const body = toMetaBody("{child} ki fees: {link}", ["child", "link"]);
    expect(body.startsWith("Sarita Tuition Bureau: {{1}}")).toBe(true);
    expect(body.endsWith("- Sarita Tuition Bureau")).toBe(true);
  });
});

describe("notification templates for Meta", () => {
  const defs = notificationTemplateDefinitions("https://sarita.example");

  it("covers every template except generic, in Hindi and English", () => {
    expect(NOTIFICATION_TEMPLATES).not.toContain("generic");
    expect(defs).toHaveLength(NOTIFICATION_TEMPLATES.length * 2);
    expect(new Set(defs.map((d) => d.language))).toEqual(new Set(["hi", "en"]));
  });

  it("uses sequential {{n}} matching the sender's per-language order, with one example each", () => {
    for (const d of defs) {
      const body = d.components[0] as { text: string; example?: { body_text: string[][] } };
      expect(body.text).not.toMatch(/\{[a-z_]+\}/);
      const numbers = [...new Set([...body.text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))];
      const vars = templateVariables(d.name as never, d.language as "hi" | "en");
      expect(numbers).toEqual(vars.map((_, i) => i + 1));
      expect(body.example?.body_text[0]).toHaveLength(vars.length);
      expect(body.text.startsWith("{{")).toBe(false);
      expect(body.text.endsWith("}}")).toBe(false);
      expect(d.category).toBe("UTILITY");
    }
  });

  it("English templates follow their own variable order", () => {
    expect(templateVariables("payment_receipt", "hi")).toEqual(["child", "period", "amount", "link"]);
    expect(templateVariables("payment_receipt", "en")).toEqual(["amount", "child", "period", "link"]);
  });
});

describe("login-code template", () => {
  it("is an authentication template with a copy-code button and 5-minute expiry", () => {
    const d = otpTemplateDefinition("sarita_login_otp", "en");
    expect(d.category).toBe("AUTHENTICATION");
    expect(JSON.stringify(d.components)).toContain('"otp_type":"COPY_CODE"');
    expect(JSON.stringify(d.components)).toContain('"code_expiration_minutes":5');
  });
});
