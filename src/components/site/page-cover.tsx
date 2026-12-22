import type { ReactNode } from "react";
import { Photo } from "@/components/ui/photo";

type Props = { photo: string; title: string; lead: string; children?: ReactNode };

/** The top every main page shares: a photo behind the title, and one line of tabs along its bottom edge. */
export function PageCover({ photo, title, lead, children }: Props) {
  return (
    <section className="cover">
      <div className="pic">
        <Photo src={photo} sizes="100vw" priority />
      </div>
      <div>
        <h1 className="xl">{title}</h1>
        <p className="lead">{lead}</p>
      </div>
      {children && <div className="tabs">{children}</div>}
    </section>
  );
}
