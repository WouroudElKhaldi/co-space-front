"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/site/dash-parts";
import { CopyField } from "@/components/ui/copy-field";
import { useConfirm } from "@/components/ui/modal";
import { useRouter } from "@/i18n/navigation";
import { send } from "@/components/send";

type Key = { id: string; name: string; prefix: string; canWrite: boolean; lastUsedAt: string | null; expiresAt: string | null };
type App = { id: string; name: string | null; connectedAt: string };
const DAYS = [30, 90, 365, 0] as const;

/**
 * Connecting an AI app: make a key (its secret is shown once, with the lines to paste), see the keys you have and
 * the apps that connected by signing in, and stop any of them. The same for an owner's space and for the admin desk.
 */
export function KeyManager({ kind, api, mcpUrl, here }: { kind: "space" | "admin"; api: string; mcpUrl: string; here: string }) {
  const t = useTranslations("assistant");
  const locale = useLocale();
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [apps, setApps] = useState<App[]>([]);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await send<{ items: Key[]; apps?: App[] }>(`${api}/keys`);
    if (!res.ok) {
      if (res.status === 401) return router.replace(`/sign-in?next=${encodeURIComponent(here)}`);
      if (res.status === 403 || res.status === 404) return router.replace("/studio");
      return setError(t("loadFailed"));
    }
    setKeys(res.body.items);
    setApps(res.body.apps ?? []);
  }, [api, here, router, t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer arrives later, not during the effect
    void load();
  }, [load]);

  const create = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    const res = await send<{ secret: string }>(`${api}/keys`, "POST", { name: String(f.get("name")).trim(), expiresInDays: Number(f.get("days")) || null, canWrite: f.get("write") === "on" });
    setBusy(false);
    if (!res.ok) return setError(res.message ?? t("failed"));
    setError("");
    setSecret(res.body.secret);
    form.reset();
    await load();
  };
  const stop = async (url: string, name: string, app: boolean) => {
    if (!(await confirm({ title: t(app ? "disconnectTitle" : "revokeTitle", { name }), body: t(app ? "disconnectBody" : "revokeBody"), yes: t(app ? "disconnect" : "revoke"), danger: true }))) return;
    setBusy(true);
    const res = await send(url, "DELETE");
    setError(res.ok ? "" : (res.message ?? t("failed")));
    await load();
    setBusy(false);
  };
  const when = (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

  return (
    <div className="aig">
      {dialog}
      <div>
        <Panel title={t("newKey")} note={t("newKeyNote")}>
          <form className="sform" onSubmit={create}>
            <label>{t("keyName")}<input name="name" required minLength={2} maxLength={60} placeholder={t("keyNameHint")} /></label>
            <label>
              {t("expires")}
              <select name="days" defaultValue="90">{DAYS.map((d) => <option key={d} value={d}>{d ? t("days", { count: d }) : t("never")}</option>)}</select>
            </label>
            <label className="radio">
              <input type="checkbox" name="write" />
              <span><b>{t("write")}</b>{t(kind === "admin" ? "writeAdmin" : "writeSpace")}</span>
            </label>
            {error && <p className="note bad" role="alert">{error}</p>}
            <button className="btn" disabled={busy}>{t("create")}</button>
          </form>
        </Panel>
        {secret && (
          <section className="panel fresh" aria-live="polite">
            <h2>{t("copyNow")}</h2>
            <CopyField label={t("secret")} value={secret} />
            <CopyField label="Claude Code" value={`claude mcp add --transport http cospace ${mcpUrl} --header "Authorization: Bearer ${secret}"`} />
            <CopyField label={t("desktop")} value={JSON.stringify({ mcpServers: { cospace: { command: "npx", args: ["mcp-remote", mcpUrl, "--header", `Authorization: Bearer ${secret}`] } } })} />
            <button type="button" className="btn soft" onClick={() => setSecret("")}>{t("copiedIt")}</button>
          </section>
        )}
      </div>
      <div>
        <Panel title={t("yourKeys")}>
          {!keys && !error && <p className="none">{t("loading")}</p>}
          {keys?.length === 0 && <p className="none">{t("noKeys")}</p>}
          <ul className="keys">
            {keys?.map((k) => (
              <li key={k.id}>
                <div>
                  <b>{k.name}</b> <code dir="ltr">{k.prefix}…</code>
                  <span>
                    {k.canWrite ? t("readWrite") : t("readOnly")} · {k.lastUsedAt ? t("lastUsed", { when: when(k.lastUsedAt) }) : t("neverUsed")}
                    {k.expiresAt && ` · ${t("until", { when: when(k.expiresAt) })}`}
                  </span>
                </div>
                <button type="button" className="btn soft" disabled={busy} onClick={() => void stop(`${api}/keys/${k.id}`, k.name, false)}>{t("revoke")}</button>
              </li>
            ))}
          </ul>
        </Panel>
        {kind === "space" && (
          <Panel title={t("apps")} note={t("appsNote")}>
            <CopyField label={t("address")} value={mcpUrl} />
            {keys && apps.length === 0 && <p className="none">{t("noApps")}</p>}
            <ul className="keys">
              {apps.map((a) => (
                <li key={a.id}>
                  <div><b>{a.name ?? t("someApp")}</b><span>{t("connected", { when: when(a.connectedAt) })}</span></div>
                  <button type="button" className="btn soft" disabled={busy} onClick={() => void stop(`${api}/connected-apps/${a.id}`, a.name ?? t("someApp"), true)}>{t("disconnect")}</button>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}
