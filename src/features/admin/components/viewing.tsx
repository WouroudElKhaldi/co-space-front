"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Link } from "@/i18n/navigation";

type Seen = { slug: string; name: string; owner: { id: string; name: string } };

/** The bar an admin sees above someone else's studio: whose it is, and the way back. */
export function ViewingBar({ name, person }: { name: string; person?: string }) {
  const t = useTranslations("admin.people");
  return (
    <div className="viewing" role="status">
      <p>{t("viewing", { name })}</p>
      {person && <Link href={`/admin/people/${person}`}>{t("theirs")}</Link>}
      <Link className="btn" href="/admin">
        <Icon name="back" flip />
        {t("back")}
      </Link>
    </div>
  );
}

/** The bar for the pages of one space. */
export function ViewingSpace({ slug }: { slug: string }) {
  const [seen, setSeen] = useState<Seen | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/v1/admin/spaces/${slug}`)
      .then((r) => (r.ok ? (r.json() as Promise<Seen>) : null))
      .then((d) => live && setSeen(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [slug]);
  return seen && <ViewingBar name={seen.owner.name} person={seen.owner.id} />;
}
