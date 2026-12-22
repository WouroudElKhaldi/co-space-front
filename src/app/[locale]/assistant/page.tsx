import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CopyField } from "@/components/ui/copy-field";
import { Icon } from "@/components/ui/icon";
import { Photo } from "@/components/ui/photo";
import { ROOM_PHOTO } from "@/content/photos";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import "@/styles/pages/assistant.css";

const STEPS = ["open", "add", "paste"] as const;
const WHY = [["app", "list"], ["live", "search"], ["book", "ticket"]] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "useAi" });
  return { title: t("meta"), description: t("lead") };
}

/** For visitors: how to search CoSpace from their own AI app. No sign-in, and nothing private is reachable this way. */
export default async function AssistantPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("useAi");
  return (
    <main id="main" className="p-ai">
      <section className="cover">
        <div className="pic">
          <Photo src={ROOM_PHOTO.lounge} sizes="100vw" priority />
        </div>
        <h1 className="xl">{t("title")}</h1>
        <p className="lead">{t("lead")}</p>
      </section>

      <section className="sec con">
        <div className="card">
          <h2 className="lg">{t("connect")}</h2>
          <p>{t("connectLead")}</p>
          <CopyField label={t("address")} value={new URL("/api/mcp/guest", env.BETTER_AUTH_URL).toString()} />
          <div className="apps">
            {(["claude", "chatgpt"] as const).map((app) => (
              <div key={app}>
                <h3>{t(`${app}.title`)}</h3>
                <ol>
                  {STEPS.map((s, i) => (
                    <li key={s}>
                      <b className="num">{i + 1}</b>
                      {t(`${app}.${s}`)}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
          <blockquote>
            <small>{t("try")}</small>
            {t("example")}
          </blockquote>
        </div>
        <div className="why">
          {WHY.map(([k, icon]) => (
            <article key={k}>
              <Icon name={icon} />
              <h3>{t(`why.${k}.title`)}</h3>
              <p>{t(`why.${k}.text`)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="sec lim">
        <div>
          <h2 className="lg">{t("limits")}</h2>
          <p>{t("limitsLead")}</p>
          <Link className="btn" href="/spaces">
            {t("browse")}
          </Link>
        </div>
        <ul>
          {(["search", "dates", "events"] as const).map((k) => (
            <li key={k}>
              <Icon name="check" />
              {t(`can.${k}`)}
            </li>
          ))}
          {(["book", "account"] as const).map((k) => (
            <li key={k} className="no">
              <Icon name="plus" />
              {t(`cannot.${k}`)}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
