import { MemberFrame } from "@/components/site/member-frame";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <MemberFrame>{children}</MemberFrame>;
}
