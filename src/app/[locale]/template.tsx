import { ViewTransition } from "react";

/** A template starts fresh on every navigation, so the old page can leave and the new one arrive (see base.css). */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page-in" exit="page-out" default="none">
      {children}
    </ViewTransition>
  );
}
