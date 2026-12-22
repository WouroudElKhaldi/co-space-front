"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { send } from "@/components/send";
import { useRouter } from "@/i18n/navigation";
import { signOut, useSession } from "@/lib/auth-client";

export type AppRequest = { clientId: string; redirectUri: string; codeChallenge: string; state?: string; /** The MCP address the app wants to reach, when it says so. */ resource?: string };
type Offer = { client: { id: string; name: string }; spaces: { slug: string; name: string }[]; admin: boolean };

const ADMIN = "admin:";

/** Where the answer goes, in words a person can check: the app's name is its own claim, this address is not. */
function destination(uri: string) {
  const url = new URL(uri);
  if (url.protocol === "https:") return url.host;
  return url.protocol === "http:" ? null : url.protocol.replace(":", "");
}

/** An AI app asks to connect: first the place it may work in, then what it may do there, then yes or no. */
export function ConnectApp({ request, here }: { request: AppRequest | null; here: string }) {
  const t = useTranslations("connect");
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const [offer, setOffer] = useState<Offer | "bad" | null>(null);
  const [place, setPlace] = useState("");
  const [step, setStep] = useState<"place" | "allow">("place");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const { clientId, redirectUri } = request ?? {};
  const signedIn = session?.user.id;

  useEffect(() => {
    if (isPending || !clientId || !redirectUri) return;
    if (!signedIn) return router.replace(`/sign-in?next=${encodeURIComponent(here)}`);
    let live = true;
    void send<Offer>(`/api/v1/oauth/request?${new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri })}`).then((res) => live && setOffer(res.ok ? res.body : "bad"));
    return () => {
      live = false;
    };
  }, [isPending, signedIn, clientId, redirectUri, here, router]);

  // A request we cannot trust never sends anyone anywhere: it ends here.
  if (!request || offer === "bad") return <Notice title={t("badTitle")} text={t("bad")} />;
  if (!offer || !session) return <p className="lead">{t("loading")}</p>;

  const wants = request.resource ? (/\/api\/mcp\/admin\/?$/.test(request.resource) ? "admin" : "space") : null;
  const places = [
    ...(wants === "admin" ? [] : offer.spaces.map((s) => ({ value: s.slug, name: s.name }))),
    ...(offer.admin && wants !== "space" ? [{ value: ADMIN, name: t("adminDesk") }] : []),
  ];
  const picked = places.find((p) => p.value === place) ?? places[0];
  const app = offer.client.name;
  const host = destination(request.redirectUri);

  const answer = async (canWrite: boolean, deny?: boolean) => {
    if (!picked) return;
    setBusy(true);
    setError(false);
    const target = picked.value === ADMIN ? { kind: "admin" } : { kind: "space", slug: picked.value };
    const res = await send<{ redirectTo: string }>("/api/v1/oauth/authorize", "POST", { clientId: request.clientId, redirectUri: request.redirectUri, codeChallenge: request.codeChallenge, state: request.state, target, canWrite, ...(deny ? { deny } : {}) });
    if (res.ok) return window.location.assign(res.body.redirectTo);
    setError(true);
    setBusy(false);
  };

  if (!picked)
    return (
      <Notice title={t("noneTitle")} text={t("none", { email: session.user.email })}>
        <Switch />
      </Notice>
    );

  if (step === "place")
    return (
      <form
        className="msg"
        onSubmit={(e) => {
          e.preventDefault();
          setStep("allow");
        }}
      >
        <h1>{t("placeTitle")}</h1>
        <p>{t("placeText", { app })}</p>
        <fieldset className="opts">
          <legend className="sr-only">{t("placeTitle")}</legend>
          {places.map((p) => (
            <label key={p.value}>
              <input type="radio" name="place" value={p.value} checked={p.value === picked.value} onChange={() => setPlace(p.value)} />
              <b>{p.name}</b>
            </label>
          ))}
        </fieldset>
        <button className="btn">{t("next")}</button>
        <p className="as">
          <bdi>{session.user.email}</bdi> <Switch />
        </p>
      </form>
    );

  return (
    <form
      className="msg"
      onSubmit={(e) => {
        e.preventDefault();
        void answer(new FormData(e.currentTarget).get("can") === "write");
      }}
    >
      <h1>{t("allowTitle", { app })}</h1>
      <p>{t.rich("allowText", { place: picked.name, b: (x) => <b>{x}</b> })}</p>
      <p className="to">
        {t("goesTo")} <b dir="ltr">{host ?? t("thisComputer")}</b>
        <small>{t("check")}</small>
      </p>
      <fieldset className="opts">
        <legend className="sr-only">{t("what")}</legend>
        <label>
          <input type="radio" name="can" value="read" defaultChecked />
          <span>
            <b>{t("read")}</b>
            <small>{t(picked.value === ADMIN ? "readAdmin" : "readSpace")}</small>
          </span>
        </label>
        <label>
          <input type="radio" name="can" value="write" />
          <span>
            <b>{t("write")}</b>
            <small>{t(picked.value === ADMIN ? "writeAdmin" : "writeSpace")}</small>
          </span>
        </label>
      </fieldset>
      <div className="two">
        <button className="btn" disabled={busy}>{t("allow")}</button>
        <button type="button" className="btn soft" disabled={busy} onClick={() => void answer(false, true)}>{t("deny")}</button>
      </div>
      {error && <p className="pb" role="alert">{t("failed")}</p>}
      <p className="as">
        {t("stopHint")} <button type="button" className="lk" onClick={() => setStep("place")}>{t("back")}</button>
      </p>
    </form>
  );
}

/** Signing out brings the person back here through the sign-in page, to choose another account. */
function Switch() {
  const t = useTranslations("connect");
  return <button type="button" className="lk" onClick={() => void signOut()}>{t("other")}</button>;
}

function Notice({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="msg">
      <h1>{title}</h1>
      <p>{text}</p>
      {children}
    </div>
  );
}
