import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageCover } from "@/components/site/page-cover";
import { CopyField } from "@/components/ui/copy-field";
import { Icon } from "@/components/ui/icon";
import { ROOM_PHOTO } from "@/content/photos";
import { Link } from "@/i18n/navigation";
import { env } from "@/lib/env";
import "@/styles/pages/assistant.css";

const ASK = ["find", "free", "where", "compare"] as const;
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
      <PageCover photo={ROOM_PHOTO.meeting} title={t("title")} lead={t("lead")}>
        <a href="#connect">{t("connect")}</a>
        <a href="#ask">{t("tabs.ask")}</a>
        <a href="#limits">{t("limits")}</a>
      </PageCover>

      <section className="sec con" id="connect">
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
          <blockquote id="ask">
            <small>{t("try")}</small>
            <ul>
              {ASK.map((k) => (
                <li key={k}>{t(`ask.${k}`)}</li>
              ))}
            </ul>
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

      <section className="sec lim" id="limits">
        <div>
          <h2 className="lg">{t("limits")}</h2>
          <p>{t("limitsLead")}</p>
          <Link className="btn" href="/spaces">
            {t("browse")}
          </Link>
        </div>
        <ul>
          {(["search", "where", "dates", "info", "events"] as const).map((k) => (
            <li key={k}>
              <Icon name="check" />
              {t(`can.${k}`)}
            </li>
          ))}
          {(["book", "account", "orders"] as const).map((k) => (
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
