"use client";

import { useEffect, useState } from "react";
import type { DetailRoom } from "./detail-types";

export type RoomAvailability = { bookable: boolean; reason: string | null; free: boolean[] | null; wholeFree: boolean | null };

/** Which seats of each room on a floor are free in a time window. Rooms still loading are missing from the map. */
export function useAvailability(slug: string, rooms: DetailRoom[], startsAt: string | null, endsAt: string | null, refresh = 0) {
  const [data, setData] = useState<{ key: string; rooms: Record<string, RoomAvailability> } | null>(null);
  const key = startsAt && endsAt ? `${rooms.map((r) => r.id).join()}|${startsAt}|${endsAt}|${refresh}` : "";

  useEffect(() => {
    if (!key || !startsAt || !endsAt) return;
    const control = new AbortController();
    const ask = async (room: DetailRoom): Promise<[string, RoomAvailability]> => {
      const base = `/api/v1/spaces/${slug}/rooms/${room.id}`;
      const q = new URLSearchParams({ startsAt, endsAt });
      if (room.bookingUnit === "seat") {
        const res = await fetch(`${base}/seats?${q}`, { signal: control.signal });
        if (!res.ok) throw new Error("seats");
        const d = (await res.json()) as { bookable: boolean; reason: string | null; seats: { free: boolean }[] };
        return [room.id, { bookable: d.bookable, reason: d.reason, free: d.seats.map((s) => s.free), wholeFree: null }];
      }
      const res = await fetch(`/api/v1/bookings/quote?${new URLSearchParams({ spaceSlug: slug, roomId: room.id, startsAt, endsAt, seats: "1", unit: "hour" })}`, { signal: control.signal });
      if (!res.ok) throw new Error("quote");
      const d = (await res.json()) as { bookable: boolean; issue: { rule: string } | null };
      return [room.id, { bookable: d.bookable || d.issue?.rule === "full", reason: d.issue?.rule ?? null, free: null, wholeFree: d.bookable }];
    };
    Promise.all(rooms.map(ask))
      .then((rows) => setData({ key, rooms: Object.fromEntries(rows) }))
      .catch((e) => e?.name !== "AbortError" && setData({ key, rooms: {} }));
    return () => control.abort();
    // `rooms` is rebuilt for each floor, `key` names it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, slug]);

  return { rooms: data?.key === key ? data.rooms : {}, loading: Boolean(key) && data?.key !== key };
}
