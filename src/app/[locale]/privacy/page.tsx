import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import content from "@/content/privacy.json";
import "@/styles/pages/privacy.css";

type Doc = { title: string; updated: string; intro: string; sections: { h: string; items?: string[]; text?: string }[] };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return { title: (content as Record<string, Doc>)[locale]?.title ?? "Privacy" };
}

/** Wraps the contact address in a mail link. */
const withMail = (s: string) => s.split(/(hello@cospace\.example)/).map((p, i) => (i % 2 ? <a key={i} href={`mailto:${p}`}>{p}</a> : p));

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const doc = (content as Record<string, Doc>)[locale] ?? (content as Record<string, Doc>).en!;
  return (
    <main id="main" className="p-privacy">
      <h1>{doc.title}</h1>
      <p className="up">{doc.updated}</p>
      <p>{doc.intro}</p>
      {doc.sections.map((s) => (
        <section key={s.h}>
          <h2>{s.h}</h2>
          {s.items ? (
            <ul>
              {s.items.map((x) => (
                <li key={x}>{withMail(x)}</li>
              ))}
            </ul>
          ) : (
            <p>{withMail(s.text ?? "")}</p>
          )}
        </section>
      ))}
    </main>
  );
}
