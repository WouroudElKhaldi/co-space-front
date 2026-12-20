"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";

type Page<T> = { items: T[]; nextCursor: string | null; waiting?: number };
type Options<T> = {
  /** Where to come back to after signing in. */
  next: string;
  /** Change it to ask the server again, for example from a timer. */
  tick?: number;
  /** A 404 means "not for you": leave for the home page instead of showing an error. */
  homeOn404?: boolean;
  /** Called with each page that arrives; `first` is true for a fresh load. */
  onPage?: (page: Page<T>, first: boolean) => void;
};

/** One list from a cursor-paged API: loads the first page, more on request, sends signed-out people to sign in. */
export function usePaged<T>(url: string, { next, tick = 0, homeOn404, onPage }: Options<T>) {
  const router = useRouter();
  const [items, setItems] = useState<T[] | null>(null);
  const [more, setMore] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const onPageRef = useRef(onPage);
  const latest = useRef(0); // only the newest question may change the list
  const busy = useRef(false); // one "load more" at a time
  const extra = useRef(false); // true once the reader has loaded beyond the first page
  const shown = useRef(false);
  useEffect(() => {
    onPageRef.current = onPage;
  });

  /** Ask for a page; the answer carries a number so a newer question can make it stale. */
  const ask = useCallback(
    async (cursor?: string) => {
      const id = ++latest.current;
      const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}limit=30${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`).catch(() => null);
      return { id, cursor, status: res?.status, page: res?.ok ? ((await res.json()) as Page<T>) : null };
    },
    [url],
  );
  /** Use an answer. A timer refresh (`quiet`) leaves a longer list and a good list alone. */
  const settle = useCallback(
    ({ id, cursor, status, page }: Awaited<ReturnType<typeof ask>>, quiet = false) => {
      if (id !== latest.current || (quiet && extra.current)) return;
      if (status === 401) return router.replace(`/sign-in?next=${encodeURIComponent(next)}`);
      if (status === 404 && homeOn404) return router.replace("/");
      if (!page) return quiet && shown.current ? undefined : setFailed(true);
      extra.current = Boolean(cursor);
      shown.current = true;
      setItems((old) => (cursor ? [...(old ?? []), ...page.items] : page.items));
      setMore(page.nextCursor);
      setFailed(false);
      onPageRef.current?.(page, !cursor);
    },
    [next, homeOn404, router],
  );

  useEffect(() => {
    const token = latest;
    extra.current = false;
    shown.current = false;
    void ask().then((r) => settle(r));
    return () => {
      token.current++;
    };
  }, [ask, settle]);
  useEffect(() => {
    if (tick && !extra.current) void ask().then((r) => settle(r, true));
  }, [tick, ask, settle]);

  const loadMore = async () => {
    if (!more || busy.current) return;
    busy.current = true;
    await ask(more).then((r) => settle(r));
    busy.current = false;
  };
  return { items, setItems, more, failed, loadMore, reload: () => ask().then((r) => settle(r)) };
}
