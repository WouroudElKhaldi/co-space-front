import { DashFrame } from "./dash-frame";
import { currentMode, currentRole } from "./guard";

/** Personal pages (account, bookings, notifications). People who are hosting, and admins, keep their side menu; people who are booking see the normal site. */
export async function MemberFrame({ children }: { children: React.ReactNode }) {
  const role = await currentRole();
  if (role !== "admin" && (await currentMode()) !== "hosting") return children;
  return <DashFrame kind={role === "admin" ? "admin" : "studio"}>{children}</DashFrame>;
}
