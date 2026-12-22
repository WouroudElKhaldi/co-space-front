"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { useQuery } from "@/components/ui/use-query";
import { TOPICS, type Topic } from "../topics";

type Fields = { name: string; email: string; message: string; extra: string };
type Errors = Partial<Record<"name" | "email" | "message", string>>;

/** The message form. Topic changes which extra detail we ask for; everything typed so far is kept. */
export function ContactForm() {
  const t = useTranslations("contact");
  const asked = useQuery("topic");
  const [picked, setTopic] = useState<Topic | null>(null);
  const topic = picked ?? TOPICS.find((k) => k === asked) ?? "booking";
  const [fields, setFields] = useState<Fields>({ name: "", email: "", message: "", extra: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [problem, setProblem] = useState("");
  const done = useRef<HTMLDivElement>(null);
  const first = useRef<Record<string, HTMLElement | null>>({});

  const set = (key: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFields((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found: Errors = {};
    if (!fields.name.trim()) found.name = t("errors.empty");
    if (!/^\S+@\S+\.\S+$/.test(fields.email.trim())) found.email = fields.email.trim() ? t("errors.email") : t("errors.emailEmpty");
    if (fields.message.trim().length < 5) found.message = t("errors.message");
    setErrors(found);
    const bad = (["name", "email", "message"] as const).find((k) => found[k]);
    if (bad) return first.current[bad]?.focus();

    setState("sending");
    try {
      const res = await fetch("/api/v1/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: fields.name.trim(), email: fields.email.trim(), topic, message: fields.message.trim(), ...(fields.extra.trim() ? { extra: fields.extra.trim() } : {}) }),
      });
      if (res.ok) {
        setState("sent");
        requestAnimationFrame(() => done.current?.focus());
        return;
      }
      setProblem(res.status === 429 ? t("errors.tooMany") : t("errors.failed"));
    } catch {
      setProblem(t("errors.failed"));
    }
    setState("failed");
  }

  if (state === "sent") {
    return (
      <div className="sent" ref={done} tabIndex={-1}>
        <h2 className="md">{t("sent.title", { name: fields.name.trim() })}</h2>
        <p className="lead">{t("sent.text")}</p>
      </div>
    );
  }

  const extraLabel = topic === "booking" || topic === "listing" || topic === "event" ? t(`extra.${topic}.label`) : null;

  return (
    <form onSubmit={submit} noValidate>
      <h2>{t("form.title")}</h2>
      <fieldset>
        <legend>{t("form.about")}</legend>
        <div className="tp">
          {TOPICS.map((k) => (
            <label key={k}>
              <input type="radio" name="topic" value={k} checked={topic === k} onChange={() => setTopic(k)} />
              {t(`topics.${k}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="row">
        <div className="fd">
          <label htmlFor="c-name">{t("form.name")}</label>
          <input id="c-name" ref={(el) => void (first.current.name = el)} value={fields.name} onChange={set("name")} autoComplete="name" aria-invalid={Boolean(errors.name)} aria-describedby="c-name-e" />
          <span className="er" id="c-name-e">{errors.name}</span>
        </div>
        <div className="fd">
          <label htmlFor="c-email">{t("form.email")}</label>
          <input id="c-email" ref={(el) => void (first.current.email = el)} type="email" value={fields.email} onChange={set("email")} autoComplete="email" dir="ltr" aria-invalid={Boolean(errors.email)} aria-describedby="c-email-e" />
          <span className="er" id="c-email-e">{errors.email}</span>
        </div>
      </div>
      {extraLabel && (
        <div className="fd">
          <label htmlFor="c-extra">{extraLabel}</label>
          <input id="c-extra" value={fields.extra} onChange={set("extra")} maxLength={120} placeholder={t(`extra.${topic as "booking" | "listing" | "event"}.hint`)} />
        </div>
      )}
      <div className="fd">
        <label htmlFor="c-message">{t("form.message")}</label>
        <textarea id="c-message" ref={(el) => void (first.current.message = el)} value={fields.message} onChange={set("message")} maxLength={2000} aria-invalid={Boolean(errors.message)} aria-describedby="c-message-e" />
        <span className="er" id="c-message-e">{errors.message}</span>
      </div>
      <div className="snd">
        <button className="btn" disabled={state === "sending"}>
          {state === "sending" ? t("form.sending") : t("form.send")}
        </button>
        <p role="status">{state === "failed" ? problem : t("form.privacy")}</p>
      </div>
    </form>
  );
}
