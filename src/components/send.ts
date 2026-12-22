export type Sent<T> = { ok: true; body: T } | { ok: false; status: number; message: string | null };

/** Calls our API from the browser and hands back either the answer or the server's own words for what went wrong. */
export async function send<T = unknown>(url: string, method = "GET", body?: unknown): Promise<Sent<T>> {
  const form = body instanceof FormData;
  const res = await fetch(url, { method, ...(body === undefined ? {} : form ? { body } : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) }).catch(() => null);
  const data = (await res?.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  return res?.ok ? { ok: true, body: data as T } : { ok: false, status: res?.status ?? 0, message: data?.error?.message ?? null };
}
