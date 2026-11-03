import { z } from "zod";

export const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(3, "Isi email atau username.").max(254)
    .refine(
      (value) => z.email().safeParse(value).success || /^[a-z0-9][a-z0-9._@+-]{2,99}$/.test(value),
      "Gunakan email atau username yang valid.",
    ),
  // Never trim a password: leading/trailing spaces may be intentional.
  password: z.string().min(1, "Isi kata sandi.").max(1024, "Kata sandi terlalu panjang."),
});

export type LoginState = {
  error: string;
  fieldErrors?: { identifier?: string[]; password?: string[] };
};

export type LogoutState = { error: string };
