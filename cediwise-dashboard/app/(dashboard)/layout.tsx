import { AppShell } from "@/components/dashboard/app-shell";
import { isAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { countUnreadInbound } from "@/lib/support-cases/inbox";
import { redirect } from "next/navigation";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // null means the lookup failed: deny, but say so instead of "not an admin".
  const admin = await isAdmin(user.id, user.email ?? undefined).catch(() => null);
  if (!admin) {
    redirect(`/login?error=${admin === null ? "unavailable" : "unauthorized"}`);
  }

  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const displayName =
    (meta?.full_name as string) ?? (meta?.name as string) ?? null;

  return (
    <AppShell
      userEmail={user.email ?? undefined}
      displayName={displayName}
      unreadCount={await countUnreadInbound()}
    >
      {children}
    </AppShell>
  );
}
