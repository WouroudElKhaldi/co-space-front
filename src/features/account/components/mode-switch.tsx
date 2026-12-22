"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useRouter } from "@/i18n/navigation";
import { type Mode, switchMode } from "./use-me";

type Props = { to: Mode; className?: string; icon?: boolean; /** Stay on this page instead of going to that side's first page. */ stay?: boolean; onDone?: () => void };

/** The button that takes someone from booking to hosting, or back. */
export function ModeSwitch({ to, className, icon = false, stay = false, onDone }: Props) {
  const t = useTranslations("mode");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = async () => {
    setBusy(true);
    setFailed(false);
    const ok = await switchMode(to);
    setBusy(false);
    if (!ok) return setFailed(true);
    onDone?.();
    if (!stay) router.push(to === "hosting" ? "/studio" : "/spaces");
    router.refresh();
  };
  return (
    <button type="button" className={className} onClick={() => void go()} disabled={busy} aria-live="polite">
      {icon && <Icon name="switch" />}
      {failed ? t("failed") : t(to)}
    </button>
  );
}
