import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SpaceView } from "@/features/spaces/components/space-view";
import type { SpaceDetail } from "@/features/spaces/components/detail-types";
import { getSpaceDetail } from "@/features/spaces/service";
import "@/styles/pages/space.css";

export const dynamic = "force-dynamic";

const load = async (slug: string) => getSpaceDetail(slug, null).catch(() => null);
const pick = (space: SpaceDetail, locale: string) => space.translations.find((x) => x.locale === locale) ?? space.translations[0];

type Params = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, slug } = await params;
  const space = await load(slug);
  const text = space && pick(space as unknown as SpaceDetail, locale);
  return text ? { title: text.name, description: text.description } : {};
}

const WEEK = [1, 2, 3, 4, 5, 6, 0];

export default async function SpacePage({ params }: Params) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const found = await load(slug);
  if (!found) notFound();
  const space = JSON.parse(JSON.stringify(found)) as SpaceDetail;
  const t = await getTranslations("space");
  const text = pick(space, locale)!;
  const rules = space.houseRules.filter((r) => r.locale === locale).sort((a, b) => a.position - b.position);
  const day = (d: number) => new Intl.DateTimeFormat(locale === "ar" ? "ar-LB" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + d)));
  const row = (d: number) => space.openingHours.find((h) => h.weekday === d || (d === 0 && h.weekday === 7));
  const range = (d: number) => {
    const h = row(d);
    return h ? `${h.opensAt.slice(0, 5)} – ${h.closesAt.slice(0, 5)}` : null;
  };

  return (
    <main id="main" className="p-space">
      <div className="hd">
        <h1 className="xl">{text.name}</h1>
        <p className="lead">
          {space.address}. {text.description}
        </p>
      </div>

      <SpaceView space={space} name={text.name} />

      <section className="sec two" style={{ paddingTop: 0 }}>
        <div>
          {rules.length > 0 && (
            <>
              <h2 className="lg">{t("rules")}</h2>
              <ul className="host" style={{ display: "grid", gap: ".8rem", marginTop: "1.4rem" }}>
                {rules.map((r) => (
                  <li key={r.position} className="lead">
                    {r.text}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="hrs">
          <h3>{t("hours")}</h3>
          {WEEK.map((d) => (
            <div key={d}>
              <span>{day(d)}</span>
              <span className={range(d) ? "num" : ""}>{range(d) ?? t("closed")}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
