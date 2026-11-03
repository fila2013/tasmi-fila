"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createTasmiRecord } from "@/lib/tasmi/records";
import type { TasmiFormState } from "@/lib/tasmi/validation";
import { loadSlotAvailability } from "@/lib/tasmi/slot-availability";

export async function loadTasmiAvailabilityAction(date: string) {
  const { profile } = await requireRole("guru");
  return loadSlotAvailability(date, { client: await createClient(), actor: profile });
}

export async function submitTasmiAction(input: unknown): Promise<TasmiFormState> {
  const { profile } = await requireRole("guru");
  const client = await createClient();
  const result = await createTasmiRecord(input, { client, actor: profile });
  if (result.success) {
    revalidatePath("/guru");
    revalidatePath("/guru/jadwal");
  }
  return result;
}
