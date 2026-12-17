"use client";

/**
 * Passkey management (ADR-015). Users add this device's fingerprint / face / screen lock
 * as a sign-in method. The 6-digit PIN keeps working alongside it.
 */
import React, { useCallback, useEffect, useState } from "react";
import { useLanguage } from "@/i18n/LanguageContext";
import { authService } from "@/services";
import { AuthError, type PasskeyInfo } from "@/services/contracts/auth";
import { IconLock } from "@/components/ui/icons";
import { Empty, ErrorText, PageHead, Panel, fmtDate, primaryBtn } from "./ui";

export const SecurityView: React.FC = () => {
  const { dict, language } = useLanguage();
  const t = dict.app.security;
  const [supported, setSupported] = useState(true);
  const [items, setItems] = useState<PasskeyInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const fail = useCallback(
    (err: unknown) => {
      if (err instanceof AuthError && err.code === "PASSKEY_CANCELLED") setError(t.errCancelled);
      else if (err instanceof AuthError && err.code === "PASSKEY_UNAVAILABLE") setError(t.errUnavailable);
      else setError(t.errGeneric);
    },
    [t],
  );

  const load = useCallback(async () => {
    try {
      setItems(await authService.listPasskeys());
    } catch (err) {
      setItems([]);
      fail(err);
    }
  }, [fail]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- WebAuthn support is only known in the browser
    setSupported(authService.passkeysSupported());
    load();
  }, [load]);

  const add = async () => {
    setBusy(true);
    setError("");
    try {
      await authService.registerPasskey();
      await load();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm(t.removeConfirm)) return;
    setError("");
    try {
      await authService.removePasskey(id);
      await load();
    } catch (err) {
      fail(err);
    }
  };

  return (
    <>
      <PageHead title={t.title} sub={t.sub} />
      <Panel
        title={t.passkeys}
        action={
          supported && (
            <button type="button" onClick={add} disabled={busy} className={`${primaryBtn} h-9 px-4 text-[13px]`}>
              <IconLock size={14} /> {busy ? t.adding : t.add}
            </button>
          )
        }
      >
        {!supported && <p className="text-[14px] text-text-secondary mb-3">{t.unsupported}</p>}
        {error && <div className="mb-3"><ErrorText text={error} /></div>}
        {items === null ? (
          <p className="font-mono text-[12px] text-text-muted">…</p>
        ) : items.length === 0 ? (
          <Empty text={t.empty} />
        ) : (
          <ul className="divide-y divide-border-subtle">
            {items.map((p) => (
              <li key={p.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{p.name || t.unnamed}</p>
                  <p className="font-mono text-[12px] text-text-muted">
                    {t.added} {fmtDate(p.createdAt, language)} · {t.lastUsed} {p.lastUsedAt ? fmtDate(p.lastUsedAt, language) : t.never}
                  </p>
                </div>
                <button type="button" onClick={() => remove(p.id)} className="text-[13px] text-status-error hover:underline cursor-pointer shrink-0">
                  {t.remove}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-[12px] text-text-muted">{t.pinNote}</p>
      </Panel>
    </>
  );
};
