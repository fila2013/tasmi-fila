import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export type InputGate = "open" | "closed" | "unavailable";

/** Fail closed on missing settings or connection errors, including malformed responses. */
export async function readInputGate(client: SupabaseClient<Database>): Promise<InputGate> {
  try {
    const { data, error } = await client.from("system_settings").select("is_input_session_active").eq("id", 1).maybeSingle();
    if (error || !data || typeof data.is_input_session_active !== "boolean") return "unavailable";
    return data.is_input_session_active ? "open" : "closed";
  } catch {
    return "unavailable";
  }
}
