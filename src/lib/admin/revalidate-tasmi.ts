import "server-only";
import { revalidatePath } from "next/cache";

export function revalidateTasmiViews() {
  for (const path of ["/admin", "/admin/monitoring", "/admin/pengaturan", "/admin/sertifikat", "/guru", "/guru/input", "/guru/jadwal"]) revalidatePath(path);
  revalidatePath("/admin/sertifikat/[id]", "page");
}
