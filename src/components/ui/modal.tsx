"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./icon";

type ModalProps = { title: string; intro?: string; onClose: () => void; children: ReactNode };

/** A pop-up over the dashboard. It is on screen for as long as it is rendered; Escape and a click outside close it. */
export function Modal({ title, intro, onClose, children }: ModalProps) {
  const t = useTranslations("dash");
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
  }, []);
  return (
    <dialog className="modal" ref={box} aria-label={title} onClose={onClose} onMouseDown={(e) => e.target === box.current && box.current.close()}>
      <div className="mb">
        <header>
          <div>
            <h2>{title}</h2>
            {intro && <p>{intro}</p>}
          </div>
          <button type="button" onClick={() => box.current?.close()} aria-label={t("close")}>
            <Icon name="plus" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

type Question = { title: string; body: string; yes: string; danger?: boolean };

/** Asks before something that is hard to undo: `if (await confirm({...}))`. Render `dialog` somewhere in the component. */
export function useConfirm() {
  const t = useTranslations("dash");
  const [ask, setAsk] = useState<(Question & { answer: (yes: boolean) => void }) | null>(null);
  const confirm = useCallback((q: Question) => new Promise<boolean>((answer) => setAsk({ ...q, answer })), []);
  const reply = (yes: boolean) => {
    ask?.answer(yes);
    setAsk(null);
  };
  const dialog = ask && (
    <Modal title={ask.title} intro={ask.body} onClose={() => reply(false)}>
      <div className="mf">
        <button type="button" className={`btn${ask.danger ? " danger" : ""}`} onClick={() => reply(true)}>
          {ask.yes}
        </button>
        <button type="button" className="btn soft" onClick={() => reply(false)}>
          {t("cancel")}
        </button>
      </div>
    </Modal>
  );
  return { confirm, dialog };
}
