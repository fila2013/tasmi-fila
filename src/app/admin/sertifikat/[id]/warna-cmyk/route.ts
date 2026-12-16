import { getCurrentAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { loadCertificateRecord } from "@/lib/certificates/record";
import { certificateCmykResponse } from "@/lib/certificates/cmyk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await getCurrentAccount();
  return certificateCmykResponse(request, (await params).id, {
    actor: account?.profile ?? null,
    loadRecord: async (id) => loadCertificateRecord(id, { client: await createClient(), actor: account?.profile ?? null }),
  });
}
