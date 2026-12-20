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
  useEffect(() => {
    onPageRef.current = onPage;
  });

  const request = useCallback(
    async (cursor?: string): Promise<Page<T> | number | null> => {
      const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}limit=30${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`).catch(() => null);
      return res?.ok ? ((await res.json()) as Page<T>) : (res?.status ?? null);
    },
    [url],
  );
  const apply = useCallback(
    (result: Page<T> | number | null, cursor?: string) => {
      if (result === 401) return router.replace(`/sign-in?next=${next}`);
      if (result === 404 && homeOn404) return router.replace("/");
      if (result === null || typeof result === "number") return setFailed(true);
      setItems((old) => (cursor ? [...(old ?? []), ...result.items] : result.items));
      setMore(result.nextCursor);
      setFailed(false);
      onPageRef.current?.(result, !cursor);
    },
    [next, homeOn404, router],
  );

  useEffect(() => {
    let live = true;
    void request().then((result) => live && apply(result));
    return () => {
      live = false;
    };
  }, [request, apply, tick]);

  return { items, setItems, more, failed, reload: () => request().then((result) => apply(result)), loadMore: () => (more ? request(more).then((result) => apply(result, more)) : undefined) };
}
