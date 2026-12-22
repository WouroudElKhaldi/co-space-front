"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/site/dash-parts";
import { Icon } from "@/components/ui/icon";
import { Modal, useConfirm } from "@/components/ui/modal";
import { useRouter } from "@/i18n/navigation";
import { send } from "@/components/send";
import { type Invitation, may, type Member, type Permission, permissionKey, PERMISSIONS, type Role, type Team } from "../types";

/** The people who run a space together: who works here and as what, the invitations sent, and what each role may do. */
export function TeamPage({ slug }: { slug: string }) {
  const t = useTranslations("team");
  const locale = useLocale();
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [team, setTeam] = useState<Team | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<"invite" | "role" | null>(null);
  const [notice, setNotice] = useState("");
  const api = `/api/v1/studio/spaces/${slug}/team`;

  const load = useCallback(async () => {
    const res = await send<Team>(`/api/v1/studio/spaces/${slug}/team`);
    if (res.ok) return setTeam(res.body);
    if (res.status === 401) return router.replace(`/sign-in?next=/studio/${slug}/team`);
    if (res.status === 403 || res.status === 404) return router.replace("/studio");
    setError(t("loadFailed"));
  }, [slug, router, t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer arrives later, not during the effect
    void load();
  }, [load]);

  const run = async (url: string, method: string, body?: unknown) => {
    setBusy(true);
    const res = await send(url, method, body);
    setError(res.ok ? "" : (res.message ?? t("failed")));
    await load();
    setBusy(false);
    return res.ok;
  };

  if (!team) return error ? <p className="note bad" role="alert">{error}</p> : <p className="note">{t("loading")}</p>;

  const manages = may(team.me, "team.manage");
  // Nobody can hand out more than they hold themselves.
  const holds = (r: Role) => r.permissions.every((p) => may(team.me, p));
  const givable = team.roles.filter(holds);
  const day = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

  const changeRole = async (m: Member, roleId: string) => {
    const role = team.roles.find((r) => r.id === roleId);
    if (role && (await confirm({ title: t("changeTitle", { name: m.name, role: role.name }), body: t("changeBody"), yes: t("changeYes") }))) await run(`${api}/members/${m.id}`, "PATCH", { roleId });
  };
  const remove = async (m: Member) => {
    if (await confirm({ title: t("removeTitle", { name: m.name }), body: t("removeBody"), yes: t("remove"), danger: true })) await run(`${api}/members/${m.id}`, "DELETE");
  };
  const cancel = async (i: Invitation) => {
    if (await confirm({ title: t("cancelTitle", { name: i.name }), body: t("cancelBody"), yes: t("cancelYes"), danger: true })) await run(`${api}/invitations/${i.id}`, "DELETE");
  };
  const removeRole = async (r: Role) => {
    if (await confirm({ title: t("deleteRoleTitle", { name: r.name }), body: t("deleteRoleBody"), yes: t("deleteRole"), danger: true })) await run(`${api}/roles/${r.id}`, "DELETE");
  };

  return (
    <>
      <PageHeader
        title={t("title")}
        lead={t("lead")}
        back={{ href: `/studio/${slug}`, label: t("back") }}
        actions={
          manages && (
            <button type="button" className="btn" onClick={() => setOpen("invite")}>
              <Icon name="plus" />
              {t("invite")}
            </button>
          )
        }
      />
      {error && <p className="note bad" role="alert">{error}</p>}
      {notice && <p className="note good" role="status">{notice}</p>}

      <section className="block">
        <h2 className="hd2">
          {t("members")} <i className="count num">{team.members.length}</i>
        </h2>
        <div className="sheet">
          <table>
            <thead>
              <tr>
                <th scope="col">{t("member")}</th>
                <th scope="col">{t("role")}</th>
                <th scope="col"><span className="sr-only">{t("actions")}</span></th>
              </tr>
            </thead>
            <tbody>
              {team.members.map((m) => {
                const theirs = team.roles.find((r) => r.id === m.role.id);
                const mayChange = manages && !m.isMe && !m.isOwner && (!theirs || holds(theirs));
                return (
                  <tr key={m.id}>
                    <td>
                      <div className="who">
                        <span className="avatar" aria-hidden="true">{m.name.trim().charAt(0).toUpperCase()}</span>
                        <div>
                          <b>
                            <bdi>{m.name}</bdi> {m.isMe && <i className="st">{t("you")}</i>}
                          </b>
                          <span><bdi dir="ltr">{m.email}</bdi></span>
                        </div>
                      </div>
                    </td>
                    <td>
                      {mayChange ? (
                        <select className="pick" aria-label={t("roleOf", { name: m.name })} value={m.role.id} disabled={busy} onChange={(e) => void changeRole(m, e.target.value)}>
                          {!givable.some((r) => r.id === m.role.id) && <option value={m.role.id} disabled>{m.role.name}</option>}
                          {givable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                        </select>
                      ) : (
                        m.isOwner ? t("owner") : m.role.name
                      )}
                    </td>
                    <td className="end">
                      {mayChange && <button type="button" className="btn soft" disabled={busy} onClick={() => void remove(m)}>{t("remove")}</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {manages && (
      <section className="block">
        <h2 className="hd2">{t("invitations")}</h2>
        {team.invitations.length === 0 ? (
          <p className="none card">{t("noInvitations")}</p>
        ) : (
          <div className="sheet">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t("invitee")}</th>
                  <th scope="col" className="wide">{t("role")}</th>
                  <th scope="col">{t("status")}</th>
                  <th scope="col" className="wide">{t("sent")}</th>
                  <th scope="col"><span className="sr-only">{t("actions")}</span></th>
                </tr>
              </thead>
              <tbody>
                {team.invitations.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <div className="who">
                        <div>
                          <b><bdi>{i.name}</bdi></b>
                          <span><bdi dir="ltr">{i.email}</bdi></span>
                        </div>
                      </div>
                    </td>
                    <td className="wide">{i.role.name}</td>
                    <td><span className={`st ${i.status === "accepted" ? "approved" : i.status}`}>{t(`inviteStatus.${i.status}`)}</span></td>
                    <td className="wide">{t("sentBy", { name: i.invitedBy, date: day(i.createdAt) })}</td>
                    <td className="end">{i.status === "pending" && <button type="button" className="btn soft" disabled={busy} onClick={() => void cancel(i)}>{t("cancelInvite")}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}

      <section className="block">
        <div className="hdr">
          <div>
            <h2 className="hd2">{t("roles")}</h2>
            <p>{t("rolesLead")}</p>
          </div>
          {manages && (
            <button type="button" className="btn soft" onClick={() => setOpen("role")}>
              <Icon name="plus" />
              {t("newRole")}
            </button>
          )}
        </div>
        <div className="folds">
          <details>
            <summary>
              <b>{t("owner")}</b>
              <Icon name="plus" />
            </summary>
            <p>{t("ownerRole")}</p>
          </details>
          {team.roles.map((r) => (
            // A saved role comes back with new permissions, so its form starts over from them.
            <details key={`${r.id}-${r.permissions.join()}-${r.name}`}>
              <summary>
                <b>{r.name}</b>
                <span>{t("memberCount", { count: r.memberCount })}</span>
                <Icon name="plus" />
              </summary>
              <RoleForm role={r} team={team} locked={!manages || !holds(r) || team.members.some((m) => m.isMe && m.role.id === r.id)} busy={busy} onSave={(body) => run(`${api}/roles/${r.id}`, "PATCH", body)} onDelete={r.memberCount ? undefined : () => void removeRole(r)} />
            </details>
          ))}
        </div>
      </section>

      {open === "invite" && (
        <Modal title={t("inviteTitle")} intro={t("inviteIntro")} onClose={() => setOpen(null)}>
          <InviteForm
            roles={givable}
            onSend={async (body) => {
              const res = await send(`${api}/invitations`, "POST", body);
              if (!res.ok) return res.message ?? t("failed");
              setOpen(null);
              setNotice(t("inviteSent", { email: body.email }));
              await load();
              return null;
            }}
          />
        </Modal>
      )}
      {open === "role" && (
        <Modal title={t("newRole")} onClose={() => setOpen(null)}>
          <RoleForm team={team} busy={busy} onSave={async (body) => (await run(`${api}/roles`, "POST", body)) && setOpen(null)} />
        </Modal>
      )}
      {dialog}
    </>
  );
}

function InviteForm({ roles, onSend }: { roles: Role[]; onSend: (body: { name: string; email: string; roleId: string }) => Promise<string | null> }) {
  const t = useTranslations("team");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!roles.length) return <p>{t("noRoleToGive")}</p>;
  return (
    <form
      className="sform"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        const problem = await onSend({ name: String(f.get("name")).trim(), email: String(f.get("email")).trim(), roleId: String(f.get("role")) });
        if (problem) {
          setError(problem);
          setBusy(false);
        }
      }}
    >
      <label>{t("name")}<input name="name" required minLength={2} maxLength={80} autoComplete="off" /></label>
      <label>{t("email")}<input name="email" type="email" dir="ltr" required maxLength={200} autoComplete="off" /></label>
      <label>
        {t("role")}
        <select name="role">{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
      </label>
      {error && <p className="note bad" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? t("sending") : t("sendInvite")}</button>
    </form>
  );
}

function RoleForm({ role, team, locked, busy, onSave, onDelete }: { role?: Role; team: Team; locked?: boolean; busy: boolean; onSave: (body: { name: string; description: string | null; permissions: Permission[] }) => unknown; onDelete?: () => void }) {
  const t = useTranslations("team");
  return (
    <form
      className="sform"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onSave({ name: String(f.get("name")).trim(), description: String(f.get("about")).trim() || null, permissions: f.getAll("p") as Permission[] });
      }}
    >
      <label>{t("roleName")}<input name="name" required minLength={2} maxLength={40} defaultValue={role?.name} disabled={locked} /></label>
      <label>{t("roleAbout")}<input name="about" maxLength={200} defaultValue={role?.description ?? ""} disabled={locked} /></label>
      <fieldset className="perms" disabled={locked}>
        <legend>{t("permissions")}</legend>
        {PERMISSIONS.map((p) => (
          <label key={p}>
            <input type="checkbox" name="p" value={p} defaultChecked={role?.permissions.includes(p)} disabled={!may(team.me, p)} />
            <span>
              <b>{t(`can.${permissionKey(p)}.title`)}</b>
              <small>{t(`can.${permissionKey(p)}.text`)}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {locked ? (
        <p className="hint">{t("roleLocked")}</p>
      ) : (
        <div className="mf">
          <button className="btn" disabled={busy}>{role ? t("saveRole") : t("createRole")}</button>
          {onDelete && <button type="button" className="btn soft" disabled={busy} onClick={onDelete}>{t("deleteRole")}</button>}
        </div>
      )}
    </form>
  );
}
