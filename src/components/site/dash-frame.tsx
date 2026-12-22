import { DashShell } from "./dash-shell";
import { currentMode, currentRole } from "./guard";

/** The dashboard frame with the menu that fits the person, so it stays the same from page to page. */
export async function DashFrame({ kind, children }: { kind: "studio" | "admin"; children: React.ReactNode }) {
  const [role, mode] = await Promise.all([currentRole(), currentMode()]);
  return (
    <DashShell kind={kind} admin={role === "admin"} hosting={mode === "hosting"}>
      {children}
    </DashShell>
  );
}
