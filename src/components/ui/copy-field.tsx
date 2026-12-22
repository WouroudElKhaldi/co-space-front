"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

/** One line of text to copy, such as an address or a key, with the button that copies it. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const t = useTranslations("assistant");
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    } catch {
      /* the text stays selectable, so it can still be copied by hand */
    }
  };
  return (
    <div className="copyf">
      <span>{label}</span>
      <div>
        <code dir="ltr">{value}</code>
        <button type="button" onClick={() => void copy()} aria-live="polite">
          {done ? t("copied") : t("copy")}
        </button>
      </div>
    </div>
  );
}
