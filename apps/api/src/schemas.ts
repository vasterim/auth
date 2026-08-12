import { z } from "zod";

const email = z
  .email("Geçerli bir e-posta adresi girin.")
  .max(254, "E-posta adresi çok uzun.")
  .transform((value) => value.trim().toLocaleLowerCase("en-US"));

const password = z
  .string()
  .min(8, "Parola en az 8 karakter olmalı.")
  .max(128, "Parola en fazla 128 karakter olabilir.");

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Ad en az 2 karakter olmalı.")
    .max(50, "Ad en fazla 50 karakter olabilir.")
    .transform((value) => value.normalize("NFC").replaceAll(/\s+/g, " ")),
  email,
  password,
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});
