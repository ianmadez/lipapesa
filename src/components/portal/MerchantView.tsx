"use client";

/** /portal/merchant — Till overview, STK collection, checkout links, MDR monthly settlements. */
import React, { useCallback, useEffect, useState } from "react";
import { merchantService, paymentService } from "@/services";
import { useLanguage } from "@/i18n/LanguageContext";
import { AUTH_CONFIG, toE164 } from "@/config/auth";
import type { MerchantTill, PaymentRail, SettlementSummary, Transaction } from "@/types/fintech";
import { RoleGate, usePortal } from "./PortalShell";
import { AmountInput, Empty, ErrorText, LedgerTable, PageHead, Panel, PhoneInput, RailSelect, Stat, Status, fieldInput, fieldLabel, fmtDate, fmtMonth, primaryBtn, tzs } from "./ui";

const Inner: React.FC = () => {
  const { session } = usePortal();
  const { dict, language } = useLanguage();
  const m = dict.app.merchant;
  const tillNumber = session.tillNumber!;
  const school = session.merchantVertical === "SCHOOL_EDUPAY";
  const [till, setTill] = useState<MerchantTill | null>(null);
  const [history, setHistory] = useState<SettlementSummary[]>([]);
  const [ledger, setLedger] = useState<Transaction[]>([]);

  const load = useCallback(async () => {
    const [t, h, l] = await Promise.all([
      merchantService.getTill(tillNumber),
      merchantService.getSettlementHistory(tillNumber),
      paymentService.getTransactions({ tillNumber, limit: 25 }),
    ]);
    setTill(t);
    setHistory(h);
    setLedger(l);
  }, [tillNumber]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch; state is set after the request resolves
    load().catch(() => {});
  }, [load]);

  // STK collection
  const [rail, setRail] = useState<PaymentRail>("MPESA");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const collect = async (e: React.FormEvent) => {
    e.preventDefault();
    const customerPhone = toE164(phone);
    if (!AUTH_CONFIG.phonePattern.test(customerPhone)) return setErr(dict.app.auth.errPhone);
    setBusy(true);
    setErr("");
    try {
      await paymentService.sendStkPush({ rail, amountTzs: Number(amount), customerPhone, tillNumber, description: ref.trim() || undefined });
      setPhone("");
      setAmount("");
      setRef("");
      await load();
    } catch (error) {
      setErr(error instanceof Error ? error.message : dict.app.auth.errGeneric);
    } finally {
      setBusy(false);
    }
  };

  // Checkout link
  const [linkAmount, setLinkAmount] = useState("");
  const [linkRef, setLinkRef] = useState("");
  const [link, setLink] = useState("");
  const [linkErr, setLinkErr] = useState("");
  const [copied, setCopied] = useState(false);

  const makeLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkErr("");
    try {
      setLink(await merchantService.createCheckoutLink(tillNumber, Number(linkAmount), linkRef));
      setCopied(false);
    } catch (error) {
      setLinkErr(error instanceof Error ? error.message : dict.app.auth.errGeneric);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      /* clipboard blocked: the link stays visible to copy by hand */
    }
  };

  return (
    <>
      <PageHead title={m.title} sub={m.sub} />
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Stat accent label={m.till} value={tillNumber} sub={`${m.prefix}: ${till?.billablePrefix ?? "—"}`} />
        <Stat label={m.gross} value={tzs(till?.monthlyGrossTzs ?? 0)} sub={`${m.vertical}: ${dict.app.shell.verticals[till?.vertical ?? "ECOMMERCE"]}`} />
        <Stat label={m.fee} value={tzs(till?.monthlyMdrTzs ?? 0)} sub={`${m.mdrRate}: ${till?.mdrRatePercent ?? "—"}%`} />
        <Stat
          label={m.net}
          value={tzs((till?.monthlyGrossTzs ?? 0) - (till?.monthlyMdrTzs ?? 0))}
          sub={`${m.settleOn}: ${till ? fmtDate(`${till.nextSettlementDate}T12:00:00Z`, language).split(",")[0] : "—"}`}
        />
      </div>
      {school && <p className="mt-3 text-[13px] text-text-secondary">{dict.merchant.eduPayNotice}</p>}

      <div className="mt-6 grid lg:grid-cols-[1.3fr_1fr] gap-4 sm:gap-6 items-start">
        <Panel title={m.collect}>
          <form onSubmit={collect} className="space-y-4">
            <RailSelect value={rail} onChange={setRail} label={dict.app.pay.payFrom} />
            <div className="grid sm:grid-cols-2 gap-3">
              <PhoneInput id="cust" label={m.customerPhone} value={phone} onChange={setPhone} />
              <AmountInput id="amt" label={dict.app.pay.amount} value={amount} onChange={setAmount} />
              <div className="sm:col-span-2">
                <label htmlFor="ref" className={fieldLabel}>{school ? m.studentRef : m.orderRef}</label>
                <input id="ref" required={school} value={ref} onChange={(e) => setRef(e.target.value)} className={`${fieldInput} font-mono`} />
              </div>
            </div>
            <ErrorText text={err} />
            <button type="submit" disabled={busy || !amount} className={`${primaryBtn} w-full sm:w-auto`}>{busy ? dict.common.loading : m.collectSubmit}</button>
          </form>
        </Panel>

        <Panel title={m.checkout}>
          <form onSubmit={makeLink} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <AmountInput id="lamt" label={dict.app.pay.amount} value={linkAmount} onChange={setLinkAmount} />
              <div>
                <label htmlFor="lref" className={fieldLabel}>{school ? m.studentRef : m.orderRef}</label>
                <input id="lref" required value={linkRef} onChange={(e) => setLinkRef(e.target.value)} className={`${fieldInput} font-mono`} />
              </div>
            </div>
            <ErrorText text={linkErr} />
            <button type="submit" disabled={!linkAmount || !linkRef} className={`${primaryBtn} w-full`}>{m.checkoutSubmit}</button>
            {link && (
              <div className="rounded-lg border border-border-subtle bg-bg-canvas p-3">
                <p className="text-[12px] text-text-muted">{m.checkoutReady}</p>
                <p className="mt-1 font-mono text-[12px] break-all">{link}</p>
                <button type="button" onClick={copy} className="mt-2 text-[13px] text-brand-primary font-medium hover:underline cursor-pointer">
                  {copied ? dict.common.copied : dict.common.copy}
                </button>
              </div>
            )}
          </form>
        </Panel>
      </div>

      <Panel title={m.history} className="mt-6">
        {history.length === 0 ? (
          <Empty text={m.emptyHistory} />
        ) : (
          <div className="overflow-x-auto -mx-5">
            <table className="w-full text-[13px] min-w-[640px]">
              <thead>
                <tr className="text-left text-text-muted text-[11px] uppercase tracking-[0.06em]">
                  <th className="font-medium px-5 pb-2">{m.cycle}</th>
                  <th className="font-medium pb-2 text-right">{m.txns}</th>
                  <th className="font-medium pb-2 text-right">{dict.app.ledger.amount}</th>
                  <th className="font-medium pb-2 text-right">{dict.app.ledger.fee}</th>
                  <th className="font-medium pb-2 text-right">{dict.app.ledger.net}</th>
                  <th className="font-medium pb-2 pl-4">{m.payout}</th>
                  <th className="font-medium px-5 pb-2 text-right">{dict.app.ledger.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle border-t border-border-subtle">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-5 py-2.5 whitespace-nowrap">{fmtMonth(h.cycleMonth, language)}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{h.transactionCount}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{tzs(h.grossCollectionsTzs)}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-text-muted">{tzs(h.totalMdrFeeTzs)}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{tzs(h.netSettlementTzs)}</td>
                    <td className="py-2.5 pl-4 text-text-secondary">{h.payoutAccount || m.payoutNotSet}</td>
                    <td className="px-5 py-2.5 text-right"><Status code={h.status} label={m.status[h.status]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title={m.ledger} className="mt-6">
        <LedgerTable rows={ledger} showMdr empty={dict.app.overview.empty} />
      </Panel>
    </>
  );
};

export const MerchantView: React.FC = () => (
  <RoleGate role="MERCHANT">
    <Inner />
  </RoleGate>
);
