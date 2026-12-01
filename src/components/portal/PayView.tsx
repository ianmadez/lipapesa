"use client";

/**
 * /portal/pay — consumer quick-pay. Deep links from QuickServicesDrawer: /portal/pay?service=<id>.
 */
import React, { useEffect, useState } from "react";
import { paymentService } from "@/services";
import { useLanguage } from "@/i18n/LanguageContext";
import { toE164, AUTH_CONFIG } from "@/config/auth";
import type { PaymentRail, ServiceCategory, Transaction } from "@/types/fintech";
import { usePortal } from "./PortalShell";
import { AmountInput, ErrorText, PageHead, Panel, PhoneInput, RailSelect, Status, fieldInput, fieldLabel, fmtDate, primaryBtn, railName, tzs } from "./ui";

type ServiceId = "airtime" | "vouchers" | "connectivity" | "bills" | "merchant" | "send";

const SERVICES: { id: ServiceId; category?: ServiceCategory }[] = [
  { id: "airtime", category: "AIRTIME" },
  { id: "vouchers", category: "VIRTUAL_VOUCHER" },
  { id: "connectivity", category: "WIFI_MIFI" },
  { id: "bills", category: "UTILITY" },
  { id: "merchant" },
  { id: "send" },
];

/** Drawer ids that map onto a service tab. */
const ALIASES: Record<string, ServiceId> = { bundles: "airtime", qr: "merchant", withdraw: "send" };

const localPhone = (e164: string) => e164.replace(/^\+255/, "");

export const PayView: React.FC = () => {
  const { session } = usePortal();
  const { dict, language } = useLanguage();
  const p = dict.app.pay;
  const [service, setService] = useState<ServiceId>("airtime");
  const [rail, setRail] = useState<PaymentRail>("MPESA");
  const [payer, setPayer] = useState(localPhone(session.phone));
  const [target, setTarget] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Transaction | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("service") ?? "";
    const id = (ALIASES[q] ?? q) as ServiceId;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- query string is only readable after hydration on a static export
    if (SERVICES.some((s) => s.id === id)) setService(id);
  }, []);

  const pick = (id: ServiceId) => {
    setService(id);
    setTarget("");
    setError("");
    setReceipt(null);
  };

  const targetLabel = service === "merchant" ? p.tillNumber : service === "send" || service === "airtime" ? p.recipientPhone : p.accountRef;
  const targetIsPhone = service === "send" || service === "airtime";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const payerE164 = toE164(payer);
    if (!AUTH_CONFIG.phonePattern.test(payerE164)) return setError(dict.app.auth.errPhone);
    const targetValue = targetIsPhone ? toE164(target) : target.trim();
    if (targetIsPhone && !AUTH_CONFIG.phonePattern.test(targetValue)) return setError(dict.app.auth.errPhone);
    setBusy(true);
    try {
      const amountTzs = Number(amount);
      const label = p.services[service];
      const tx =
        service === "send"
          ? await paymentService.disburse({ rail, amountTzs, recipientPhone: targetValue, description: label })
          : await paymentService.sendStkPush({
              rail,
              amountTzs,
              customerPhone: payerE164,
              category: SERVICES.find((s) => s.id === service)?.category,
              tillNumber: service === "merchant" ? targetValue : undefined,
              description: service === "merchant" ? undefined : `${label} · ${targetValue}`,
            });
      setReceipt(tx);
      setAmount("");
      setTarget("");
    } catch (err) {
      setError(err instanceof Error ? err.message : dict.app.auth.errGeneric);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead title={p.title} sub={p.sub} />
      <div role="tablist" className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 print:hidden">
        {SERVICES.map((s) => (
          <button
            key={s.id}
            role="tab"
            type="button"
            aria-selected={service === s.id}
            onClick={() => pick(s.id)}
            className={`h-10 px-4 shrink-0 rounded-lg border text-[13px] font-medium cursor-pointer transition-colors ${
              service === s.id ? "bg-brand-navy border-brand-navy text-white" : "bg-white border-border-subtle text-text-secondary hover:border-text-muted"
            }`}
          >
            {p.services[s.id]}
          </button>
        ))}
      </div>

      <div className="mt-4 grid lg:grid-cols-[1fr_360px] gap-4 sm:gap-6 items-start">
        <Panel title={p.services[service]} className="print:hidden">
          <form onSubmit={submit} className="space-y-4">
            <RailSelect value={rail} onChange={setRail} label={p.payFrom} />
            <div className="grid sm:grid-cols-2 gap-3">
              {service !== "send" && <PhoneInput id="payer" label={p.payerPhone} value={payer} onChange={setPayer} />}
              {targetIsPhone ? (
                <PhoneInput id="target" label={targetLabel} value={target} onChange={setTarget} />
              ) : (
                <div>
                  <label htmlFor="target" className={fieldLabel}>{targetLabel}</label>
                  <input id="target" required value={target} onChange={(e) => setTarget(e.target.value.toUpperCase())}
                    placeholder={service === "merchant" ? "TILL-" : undefined} className={`${fieldInput} font-mono`} />
                </div>
              )}
              <AmountInput id="amount" label={p.amount} value={amount} onChange={setAmount} />
            </div>
            <ErrorText text={error} />
            <button type="submit" disabled={busy || !amount} className={`${primaryBtn} w-full sm:w-auto`}>
              {busy ? dict.common.loading : service === "send" ? p.submitSend : p.submit}
            </button>
          </form>
        </Panel>

        {receipt && (
          <Panel title={p.receipt} action={<button type="button" onClick={() => window.print()} className="text-[13px] text-brand-primary font-medium hover:underline cursor-pointer print:hidden">{p.receiptPrint}</button>}>
            <dl className="space-y-2.5 text-[13px]">
              {[
                [dict.app.ledger.ref, receipt.reference],
                [dict.app.ledger.date, fmtDate(receipt.createdAt, language)],
                [dict.app.ledger.category, dict.app.categories[receipt.category]],
                [dict.app.ledger.rail, railName(receipt.rail)],
                [p.paidTo, receipt.tillNumber ?? receipt.recipientPhone ?? receipt.description ?? "—"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="text-text-muted">{k}</dt>
                  <dd className="font-mono text-right break-all">{v}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-4 pt-3 border-t border-border-subtle">
                <dt className="text-text-muted">{dict.app.ledger.amount}</dt>
                <dd className="font-mono tabular-nums text-[18px]">{tzs(receipt.grossAmountTzs)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-text-muted">{dict.app.ledger.status}</dt>
                <dd><Status code={receipt.status} label={dict.app.statuses[receipt.status]} /></dd>
              </div>
            </dl>
            <button type="button" onClick={() => setReceipt(null)} className="mt-4 text-[13px] text-brand-primary font-medium hover:underline cursor-pointer print:hidden">{p.newPayment}</button>
          </Panel>
        )}
      </div>
    </>
  );
};
