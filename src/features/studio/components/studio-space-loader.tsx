"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { StudioSpace } from "./studio-space";

/** Finds the space among mine, so the page can show its name and send anyone else away. */
export function StudioSpaceLoader({ slug }: { slug: string }) {
  const t = useTranslations("studio.space");
  const router = useRouter();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/v1/me/spaces")
      .then(async (r) => {
        if (!live) return;
        if (r.status === 401) return router.replace(`/sign-in?next=/studio/${slug}`);
        const mine = r.ok ? ((await r.json()) as { items: { slug: string; name: string }[] }).items.find((s) => s.slug === slug) : null;
        if (!mine) return router.replace("/studio");
        setName(mine.name);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [slug, router]);
  return name ? <StudioSpace slug={slug} name={name} /> : <p className="note">{t("loading")}</p>;
}
