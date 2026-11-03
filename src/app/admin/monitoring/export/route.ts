import { getCurrentAccount } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { loadMonitoringExport, parseMonitoringFilters } from "@/lib/admin/monitoring";
import { buildMonitoringWorkbook } from "@/lib/admin/monitoring-excel";
import { jakartaDateTime } from "@/lib/tasmi/presentation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const privateHeaders = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff", Vary: "Cookie" };

export async function GET(request: Request) {
  // Route handlers do not inherit layout authorization. Check the current account here.
  const account = await getCurrentAccount();
  if (!account) return Response.json({ error: "Sesi berakhir. Masuk kembali untuk mengunduh laporan." }, { status: 401, headers: privateHeaders });
  if (account.profile.role !== "admin" || account.profile.is_active !== true) {
    return Response.json({ error: "Hanya Admin aktif yang dapat mengunduh laporan." }, { status: 403, headers: privateHeaders });
  }
  const params = new URL(request.url).searchParams;
  if (["status", "teacher_id", "class_id", "date"].some((key) => params.getAll(key).length > 1)) {
    return Response.json({ error: "Filter laporan tidak valid. Terapkan kembali filter dari halaman monitoring." }, { status: 400, headers: privateHeaders });
  }
  const parsed = parseMonitoringFilters({ status: params.get("status") ?? undefined, teacher_id: params.get("teacher_id") ?? undefined, class_id: params.get("class_id") ?? undefined, date: params.get("date") ?? undefined });
  if (!parsed.success) return Response.json({ error: parsed.error }, { status: 400, headers: privateHeaders });
  try {
    const client = await createClient();
    const result = await loadMonitoringExport(parsed.filters, { client, actor: account.profile });
    if (result.error) return Response.json({ error: result.error }, { status: 409, headers: privateHeaders });
    const bytes = await buildMonitoringWorkbook(result.records, parsed.filters);
    return new Response(new Uint8Array(bytes), { headers: {
      ...privateHeaders,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="tasmi-fila-${jakartaDateTime().date}.xlsx"`,
    } });
  } catch {
    return Response.json({ error: "Laporan Excel belum dapat dibuat. Silakan muat ulang dan coba lagi." }, { status: 500, headers: privateHeaders });
  }
}
