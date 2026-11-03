import { z } from "zod";

export type AccountFormState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

export const passwordChangeSchema = z.object({
  current_password: z.string({ error: "Masukkan kata sandi saat ini." })
    .min(1, "Masukkan kata sandi saat ini.").max(1024, "Kata sandi saat ini terlalu panjang."),
  new_password: z.string({ error: "Masukkan kata sandi baru." })
    .min(8, "Kata sandi baru minimal 8 karakter.")
    .refine((value) => new TextEncoder().encode(value).length <= 72,
      "Kata sandi baru maksimal 72 byte UTF-8. Kurangi jumlah karakter."),
  confirm_password: z.string({ error: "Konfirmasi kata sandi baru." })
    .min(1, "Konfirmasi kata sandi baru.")
    .max(1024, "Konfirmasi kata sandi terlalu panjang."),
}).superRefine((value, context) => {
  if (value.new_password !== value.confirm_password) {
    context.addIssue({ code: "custom", path: ["confirm_password"], message: "Konfirmasi kata sandi belum sesuai." });
  }
});
