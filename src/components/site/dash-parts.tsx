import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { Link } from "@/i18n/navigation";

type HeaderProps = { title: string; lead?: string; actions?: ReactNode; back?: { href: string; label: string; tour?: string } };

/** The title block of a private page: a way back, a short accent bar, the title, one line of help, and actions on the end side. */
export function PageHeader({ title, lead, actions, back }: HeaderProps) {
  return (
    <>
      {back && (
        <p className="backto" data-tour={back.tour}>
          <Link href={back.href}>
            <Icon name="back" flip />
            {back.label}
          </Link>
        </p>
      )}
      <header className="ph">
        <div>
          <h1 className="xl">{title}</h1>
          {lead && <p className="lead">{lead}</p>}
        </div>
        {actions && <div className="acts">{actions}</div>}
      </header>
    </>
  );
}

/** A titled white card. */
export function Panel({ title, note, action, className = "", children }: { title: ReactNode; note?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`panel ${className}`.trim()}>
      <div className="pt">
        <div>
          <h2>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export type Tile = { label: string; value: ReactNode; note?: ReactNode; hot?: boolean };

/** A row of headline numbers. A `hot` tile is one that waits for the reader. */
export function Tiles({ label, tiles, tour }: { label: string; tiles: Tile[]; tour?: string }) {
  return (
    <ul className={`stats n${tiles.length}`} aria-label={label} data-tour={tour}>
      {tiles.map((x) => (
        <li key={x.label} className={x.hot ? "hot" : undefined}>
          <span>{x.label}</span>
          <b className="num">{x.value}</b>
          {x.note && <small>{x.note}</small>}
        </li>
      ))}
    </ul>
  );
}

/** The same row while the numbers are on their way, so the page does not jump when they land. */
export function TilesLoading({ n }: { n: number }) {
  return (
    <ul className={`stats n${n} wait`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <li key={i}>
          <span>&nbsp;</span>
          <b>&nbsp;</b>
        </li>
      ))}
    </ul>
  );
}
