"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import type { Access } from "@/features/team/types";
import { StudioSpace } from "./studio-space";

/** Finds the space among mine, so the page can show its name and send anyone else away. */
export function StudioSpaceLoader({ slug }: { slug: string }) {
  const t = useTranslations("studio.space");
  const router = useRouter();
  const [space, setSpace] = useState<{ name: string; access?: Access; owner?: { id: string; name: string } } | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/v1/me/spaces")
      .then(async (r) => {
        if (!live) return;
        if (r.status === 401) return router.replace(`/sign-in?next=/studio/${slug}`);
        const mine = r.ok ? ((await r.json()) as { items: { slug: string; name: string; access?: Access }[] }).items.find((s) => s.slug === slug) : null;
        if (mine) return setSpace(mine);
        // An admin may open anyone's space.
        const other = await fetch(`/api/v1/admin/spaces/${slug}`);
        if (!live) return;
        if (!other.ok) return router.replace("/studio");
        setSpace((await other.json()) as { name: string; owner: { id: string; name: string } });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [slug, router]);
  return space ? <StudioSpace slug={slug} name={space.name} access={space.access} owner={space.owner} /> : <p className="note" aria-busy="true">{t("loading")}</p>;
}
