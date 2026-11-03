import { z } from "zod";

const publicEnvironmentSchema = z.object({
  url: z.url().refine((value) => ["http:", "https:"].includes(new URL(value).protocol)),
  publishableKey: z.string().trim().min(1),
});

// Read lazily: the initial page can build without a configured Supabase project.
// Next.js only inlines public variables when referenced explicitly.
export function getSupabasePublicEnv() {
  const result = publicEnvironmentSchema.safeParse({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });

  if (!result.success) {
    throw new Error(
      "Konfigurasi Supabase tidak valid. Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY pada .env.local.",
    );
  }

  return result.data;
}
