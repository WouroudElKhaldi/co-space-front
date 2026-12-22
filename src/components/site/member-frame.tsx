import { DashShell } from "./dash-shell";
import { currentRole } from "./guard";

/** Personal pages (account, bookings, notifications). Owners and admins keep their side menu; members see the normal site. */
export async function MemberFrame({ children }: { children: React.ReactNode }) {
  const role = await currentRole();
  if (role !== "owner" && role !== "admin") return children;
  return <DashShell kind={role === "admin" ? "admin" : "studio"}>{children}</DashShell>;
}
