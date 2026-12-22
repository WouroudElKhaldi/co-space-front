import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Wordmark } from "./wordmark";

const CITIES = ["beirut", "tripoli", "byblos", "batroun"] as const;

export async function SiteFooter() {
  const t = await getTranslations("footer");
  const nav = await getTranslations("nav");
  const cities = await getTranslations("cities");

  return (
    <footer>
      <div className="fcta">
        <p>{t("pitch")}</p>
        <div>
          <Link className="btn" href="/spaces">
            {t("find")}
          </Link>
          <Link className="btn soft" href="/owners">
            {nav("owners")}
          </Link>
        </div>
      </div>
      <div className="fgrid">
        <div className="fa">
          <Link className="logo" href="/" aria-label="CoSpace">
            <Wordmark />
          </Link>
          <p className="hand">{t("tagline")}</p>
        </div>
        <div>
          <h2>{t("find")}</h2>
          <ul>
            {CITIES.map((c) => (
              <li key={c}>
                <Link href={{ pathname: "/spaces", query: { city: c } }}>{cities(c)}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2>CoSpace</h2>
          <ul>
            <li>
              <Link href="/events">{nav("events")}</Link>
            </li>
            <li>
              <Link href="/about">{nav("about")}</Link>
            </li>
            <li>
              <Link href="/owners">{nav("owners")}</Link>
            </li>
          </ul>
        </div>
        <div>
          <h2>{t("help")}</h2>
          <ul>
            <li>
              <Link href="/contact">{nav("contact")}</Link>
            </li>
            <li>
              <Link href="/contact#faq">{t("questions")}</Link>
            </li>
            <li>
              <Link href="/assistant">{t("ai")}</Link>
            </li>
            <li>
              <Link href="/privacy">{t("privacy")}</Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="fbar">
        <small>{t("legal", { year: 2026 })}</small>
        <a href="#main">{t("top")}</a>
      </div>
    </footer>
  );
}
