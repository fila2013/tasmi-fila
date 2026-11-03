import { z } from "zod";

const fullName = z.string().trim().min(1, "Isi nama lengkap.").max(150, "Nama maksimal 150 karakter.");
const username = z.string().trim().toLowerCase().min(3, "Username minimal 3 karakter.").max(50, "Username maksimal 50 karakter.")
  .regex(/^[a-z0-9][a-z0-9._-]*$/, "Gunakan huruf kecil, angka, titik, garis bawah, atau tanda hubung; awali dengan huruf/angka.");
const password = z.string().min(8, "Kata sandi minimal 8 karakter.").max(72, "Kata sandi terlalu panjang.")
  .refine((value) => new TextEncoder().encode(value).length <= 72, "Kata sandi terlalu panjang; gunakan maksimal 72 byte.");

export const createTeacherSchema = z.object({ full_name: fullName, username, password }).strict();
export const updateTeacherSchema = z.object({ id: z.uuid(), full_name: fullName, username, is_active: z.boolean() }).strict();
export const resetTeacherPasswordSchema = z.object({ id: z.uuid(), password }).strict();
export const deleteTeacherSchema = z.object({ id: z.uuid(), confirm_username: z.string().trim() }).strict();

export type UserFormState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

export type AdminActor = { id: string; role: unknown; is_active: unknown };
