import { redirect } from "next/navigation";
import { getCurrentAccount } from "@/lib/auth/session";
import { getDashboardPath } from "@/lib/auth/access";

export const dynamic = "force-dynamic";

export default async function Home() {
  const account = await getCurrentAccount();
  redirect(account ? getDashboardPath(account.profile.role) : "/login");
}
