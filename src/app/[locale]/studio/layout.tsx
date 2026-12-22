import { DashShell } from "@/components/site/dash-shell";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <DashShell kind="studio">{children}</DashShell>;
}
