import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ROOM_KINDS, type RoomKind } from "@/components/floor-plan/room-kinds";
import { SpacesBrowser } from "@/features/spaces/components/spaces-browser";
import { spreadCovers } from "@/content/photos";
import type { SpaceItem } from "@/features/spaces/components/types";
import { listSpaces } from "@/features/spaces/service";
import { Link } from "@/i18n/navigation";
import "@/styles/pages/spaces.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "spaces" });
  return { title: t("meta"), description: t("title") };
}

export default async function SpacesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ city?: string; room?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { city, room } = await searchParams;
  const { items } = await listSpaces({ limit: 50, locale: locale === "ar" ? "ar" : "en" });
  const ai = await getTranslations("useAi");
  const spaces = spreadCovers(JSON.parse(JSON.stringify(items)) as SpaceItem[]);

  return (
    <main id="main" className="p-spaces">
      <SpacesBrowser spaces={spaces} initialCity={spaces.some((s) => s.city.slug === city) ? city! : ""} initialKind={(ROOM_KINDS as readonly string[]).includes(room ?? "") ? (room as RoomKind) : ""} />
      <section className="askai">
        <div>
          <h2 className="lg">{ai("title")}</h2>
          <p className="lead">{ai("lead")}</p>
        </div>
        <Link className="btn" href="/assistant">{ai("connectShort")}</Link>
      </section>
    </main>
  );
}
