"use client";

import { usePathname } from "@/i18n/navigation";
import { useEffect } from "react";

/** Fades in anything marked `.rise` as it scrolls into view. Mounted once, in the layout. */
export function Reveal() {
  const path = usePathname();
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            e.target.classList.add("in");
            seen.unobserve(e.target);
          }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    const watch = () => document.querySelectorAll(".rise:not(.in)").forEach((el) => seen.observe(el));
    watch();
    // Lists that load more rows after the page is shown also need to fade in.
    const later = new MutationObserver(watch);
    later.observe(document.body, { childList: true, subtree: true });
    return () => {
      seen.disconnect();
      later.disconnect();
    };
  }, [path]);
  return null;
}
