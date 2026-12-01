import { z } from "zod";

export const sendOtpSchema = z.object({
  phone: z.string().min(10).max(20),
});

export const verifyOtpSchema = z.object({
  phone: z.string().min(10).max(20),
  code: z.string().regex(/^\d{6}$/),
});

export const adminLoginSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(200),
});

export const signOutSchema = z.object({
  locale: z.enum(["hi", "en"]).default("hi"),
});
