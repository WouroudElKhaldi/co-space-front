import { DashFrame } from "@/components/site/dash-frame";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <DashFrame kind="studio">{children}</DashFrame>;
}
