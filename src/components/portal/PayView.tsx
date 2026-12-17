"use client";

/**
 * /portal/pay — consumer services, laid out like the client's live app (ADR-016):
 * Transaction Bundles, Pay Merchant, Send Money, Withdraw Money, Pay Bills, Airtime.
 * Deep links: /portal/pay?service=<id>. Catalogue data lives in src/config/consumerServices.ts.
 *
 * Steps the client app does not show (merchant amount after picking a store, bill account after
 * picking a category, "pay from" wallet) are the minimum needed to post a transaction.
 */
import React, { useEffect, useState } from "react";
import { paymentService } from "@/services";
import { useLanguage } from "@/i18n/LanguageContext";
import { toE164, AUTH_CONFIG } from "@/config/auth";
import {
  AGENT_LOCATIONS,
  AIRTIME_NETWORKS,
  AMOUNT_PRESETS,
  BILL_CATEGORIES,
  BUNDLES,
  CONSUMER_SERVICES,
  MERCHANTS,
  serviceFeeTzs,
  type BillCategory,
  type ConsumerServiceId,
} from "@/config/consumerServices";
import type { PaymentRail, Transaction } from "@/types/fintech";
import { usePortal } from "./PortalShell";
import { AmountInput, ErrorText, PageHead, Panel, PhoneInput, RailSelect, Status, fieldInput, fieldLabel, fmtDate, primaryBtn, railName, tzs } from "./ui";

/** Old drawer / tab ids that map onto a service. */
const ALIASES: Record<string, ConsumerServiceId> = { qr: "merchant", vouchers: "bundles", connectivity: "bundles" };

const localPhone = (e164: string) => e164.replace(/^\+255/, "");

const card = (on: boolean) =>
  `w-full text-left rounded-xl border p-4 cursor-pointer transition-colors ${
    on ? "border-brand-primary bg-brand-primary/5 ring-2 ring-brand-primary/20" : "border-border-subtle bg-white hover:border-brand-primary/50"
  }`;

const Presets: React.FC<{ values: number[]; current: string; onPick: (v: string) => void }> = ({ values, current, onPick }) => (
  <div className="flex flex-wrap gap-2 mt-2">
    {values.map((v) => (
      <button
        key={v}
        type="button"
        onClick={() => onPick(String(v))}
        aria-pressed={current === String(v)}
        className={`h-9 px-3 rounded-lg border font-mono text-[13px] cursor-pointer transition-colors ${
          current === String(v) ? "border-brand-primary bg-brand-primary text-white" : "border-border-subtle bg-white hover:border-brand-primary"
        }`}
      >
        {tzs(v)}
      </button>
    ))}
  </div>
);

export const PayView: React.FC = () => {
  const { session } = usePortal();
  const { dict, language } = useLanguage();
  const p = dict.app.pay;
  const [service, setService] = useState<ConsumerServiceId>("bundles");
  const [rail, setRail] = useState<PaymentRail>("MPESA");
  const [payer, setPayer] = useState(localPhone(session.phone));
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [bundle, setBundle] = useState("");
  const [merchant, setMerchant] = useState("");
  const [agent, setAgent] = useState("");
  const [bill, setBill] = useState<BillCategory | "">("");
  const [account, setAccount] = useState("");
  const [network, setNetwork] = useState<PaymentRail>("MPESA");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Transaction | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("service") ?? "";
    const id = (ALIASES[q] ?? q) as ConsumerServiceId;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- query string is only readable after hydration on a static export
    if ((CONSUMER_SERVICES as readonly string[]).includes(id)) setService(id);
  }, []);

  const reset = () => {
    setPhone("");
    setAmount("");
    setNote("");
    setBundle("");
    setMerchant("");
    setAgent("");
    setBill("");
    setAccount("");
    setError("");
  };

  const pick = (id: ConsumerServiceId) => {
    setService(id);
    reset();
    setReceipt(null);
  };

  const chosenBundle = BUNDLES.find((b) => b.id === bundle);
  const amountTzs = service === "bundles" ? chosenBundle?.priceTzs ?? 0 : Number(amount) || 0;
  const fee = serviceFeeTzs(service, amountTzs);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const payerE164 = toE164(payer);
    const phoneE164 = toE164(phone);
    const needsPhone = service === "bundles" || service === "send" || service === "airtime";
    if (needsPhone && !AUTH_CONFIG.phonePattern.test(phoneE164)) return setError(dict.app.auth.errPhone);
    if (service !== "send" && service !== "withdraw" && !AUTH_CONFIG.phonePattern.test(payerE164)) return setError(dict.app.auth.errPhone);
    if (service === "bundles" && !chosenBundle) return setError(p.pickBundle);
    if (service === "withdraw" && !agent) return setError(p.pickAgent);
    setBusy(true);
    try {
      let tx: Transaction;
      if (service === "send") {
        tx = await paymentService.disburse({ rail, amountTzs, recipientPhone: phoneE164, description: note.trim() || p.services.send });
      } else if (service === "withdraw") {
        const loc = AGENT_LOCATIONS.find((a) => a.id === agent)!;
        tx = await paymentService.disburse({ rail, amountTzs, recipientPhone: session.phone, description: `${p.services.withdraw} · ${loc.name}` });
      } else {
        const m = MERCHANTS.find((x) => x.id === merchant);
        const detail =
          service === "bundles" ? `${chosenBundle!.name} ${chosenBundle!.size} · ${phoneE164}`
          : service === "merchant" ? `${m?.name ?? ""}`
          : service === "bills" ? `${p.billCategories[bill as BillCategory]} · ${account.trim()}`
          : `${AIRTIME_NETWORKS.find((n) => n.id === network)?.name} · ${phoneE164}`;
        tx = await paymentService.sendStkPush({
          rail,
          amountTzs,
          customerPhone: payerE164,
          category: service === "bundles" ? "VIRTUAL_VOUCHER" : service === "merchant" ? "MERCHANT_TILL" : service === "bills" ? "UTILITY" : "AIRTIME",
          description: `${p.services[service]} · ${detail}`,
        });
      }
      setReceipt(tx);
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : dict.app.auth.errGeneric);
    } finally {
      setBusy(false);
    }
  };

  const summary = (label: string, feeLabel: string) => (
    <dl className="rounded-lg bg-bg-canvas border border-border-subtle p-3.5 space-y-1.5 text-[13px]">
      {[
        [label, amountTzs],
        [feeLabel, fee],
      ].map(([k, v]) => (
        <div key={k} className="flex justify-between">
          <dt className="text-text-muted">{k}</dt>
          <dd className="font-mono tabular-nums">TZS {tzs(v as number)}</dd>
        </div>
      ))}
      <div className="flex justify-between pt-1.5 border-t border-border-subtle font-medium">
        <dt>{p.total}</dt>
        <dd className="font-mono tabular-nums">TZS {tzs(amountTzs + fee)}</dd>
      </div>
    </dl>
  );

  const payFrom = (
    <div className="grid sm:grid-cols-2 gap-3">
      <RailSelect value={rail} onChange={setRail} label={p.payFrom} />
      {service !== "send" && service !== "withdraw" && <PhoneInput id="payer" label={p.payerPhone} value={payer} onChange={setPayer} />}
    </div>
  );

  const submitBtn = (text: string, disabled = false) => (
    <button type="submit" disabled={busy || disabled} className={`${primaryBtn} w-full sm:w-auto`}>
      {busy ? dict.common.loading : text}
    </button>
  );

  const amountField = (presets?: number[]) => (
    <div>
      <AmountInput id="amount" label={p.amount} value={amount} onChange={setAmount} />
      {presets && <Presets values={presets} current={amount} onPick={setAmount} />}
    </div>
  );

  const days = (n: number) => `${n} ${n === 1 ? p.day : p.days}`;

  let body: React.ReactNode;
  if (service === "bundles") {
    body = (
      <>
        <div className="grid sm:grid-cols-2 gap-3">
          {BUNDLES.map((b) => (
            <button key={b.id} type="button" onClick={() => setBundle(b.id)} aria-pressed={bundle === b.id} className={card(bundle === b.id)}>
              <p className="font-heading font-bold text-[16px]">{b.name}</p>
              <p className="font-mono text-[20px] mt-1">{b.size}</p>
              <p className="mt-2 text-[13px] text-text-secondary">{p.price}: <span className="font-mono text-brand-navy">TZS {tzs(b.priceTzs)}</span></p>
              <p className="text-[13px] text-text-secondary">{p.validity}: {days(b.validityDays)}</p>
            </button>
          ))}
        </div>
        <h3 className="font-heading font-bold text-[15px] pt-2">{p.completePurchase}</h3>
        <PhoneInput id="phone" label={p.phoneNumber} value={phone} onChange={setPhone} />
        {payFrom}
        {submitBtn(p.purchaseBundle)}
      </>
    );
  } else if (service === "merchant") {
    body = (
      <>
        <h3 className="font-heading font-bold text-[15px]">{p.findMerchant}</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          {MERCHANTS.map((m) => (
            <button key={m.id} type="button" onClick={() => setMerchant(m.id)} aria-pressed={merchant === m.id} className={card(merchant === m.id)}>
              <p className="font-heading font-bold text-[16px]">{m.name}</p>
              <p className="text-[13px] text-text-secondary">{p.merchantCategories[m.category] ?? m.category}</p>
              <p className="mt-1 font-mono text-[12px] text-text-muted">{m.location} • {m.distanceKm} km</p>
            </button>
          ))}
        </div>
        {merchant && (
          <>
            {amountField()}
            {payFrom}
            {submitBtn(p.payMerchant, !amount)}
          </>
        )}
      </>
    );
  } else if (service === "send") {
    body = (
      <>
        <PhoneInput id="phone" label={p.recipientPhone} value={phone} onChange={setPhone} />
        {amountField(AMOUNT_PRESETS.send)}
        <div>
          <label htmlFor="note" className={fieldLabel}>{p.description}</label>
          <input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} className={fieldInput} />
        </div>
        {payFrom}
        {summary(p.summaryAmount, p.fee)}
        {submitBtn(p.submitSend, !amount)}
      </>
    );
  } else if (service === "withdraw") {
    body = (
      <>
        <h3 className="font-heading font-bold text-[15px]">{p.withdrawalAmount}</h3>
        {amountField(AMOUNT_PRESETS.withdraw)}
        <h3 className="font-heading font-bold text-[15px] pt-2">{p.selectAgent}</h3>
        <div className="grid gap-3">
          {AGENT_LOCATIONS.map((a) => (
            <button key={a.id} type="button" onClick={() => setAgent(a.id)} aria-pressed={agent === a.id} className={card(agent === a.id)}>
              <p className="font-heading font-bold text-[16px]">{a.name}</p>
              <p className="text-[13px] text-text-secondary">{a.address}</p>
              <p className="mt-1 font-mono text-[12px] text-text-muted">{a.distanceKm} km {p.away}</p>
            </button>
          ))}
        </div>
        {payFrom}
        {summary(p.summaryWithdrawal, p.serviceFee)}
        {submitBtn(p.requestWithdrawal, !amount)}
      </>
    );
  } else if (service === "bills") {
    body = (
      <>
        <h3 className="font-heading font-bold text-[15px]">{p.selectBillCategory}</h3>
        <div className="grid grid-cols-2 gap-3">
          {BILL_CATEGORIES.map((c) => (
            <button key={c} type="button" onClick={() => setBill(c)} aria-pressed={bill === c} className={card(bill === c)}>
              <p className="font-heading font-bold text-[16px]">{p.billCategories[c]}</p>
            </button>
          ))}
        </div>
        {bill && (
          <>
            <div>
              <label htmlFor="account" className={fieldLabel}>{p.accountRef}</label>
              <input id="account" required value={account} onChange={(e) => setAccount(e.target.value.toUpperCase())} className={`${fieldInput} font-mono`} />
            </div>
            {amountField()}
            {payFrom}
            {submitBtn(p.payBill, !amount)}
          </>
        )}
      </>
    );
  } else {
    body = (
      <>
        <PhoneInput id="phone" label={p.phoneNumber} value={phone} onChange={setPhone} />
        <div>
          <p className={fieldLabel}>{p.selectNetwork}</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {AIRTIME_NETWORKS.map((n) => (
              <button key={n.id} type="button" onClick={() => setNetwork(n.id)} aria-pressed={network === n.id} className={`${card(network === n.id)} !p-3 text-center font-medium`}>
                {n.name}
              </button>
            ))}
          </div>
        </div>
        {amountField(AMOUNT_PRESETS.airtime)}
        {payFrom}
        {summary(p.summaryAirtime, p.serviceFee)}
        {submitBtn(p.topUp, !amount)}
      </>
    );
  }

  return (
    <>
      <PageHead title={p.title} sub={p.sub} />
      <div role="tablist" className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 print:hidden">
        {CONSUMER_SERVICES.map((id) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={service === id}
            onClick={() => pick(id)}
            className={`h-10 px-4 shrink-0 rounded-lg border text-[13px] font-medium cursor-pointer transition-colors ${
              service === id ? "bg-brand-navy border-brand-navy text-white" : "bg-white border-border-subtle text-text-secondary hover:border-text-muted"
            }`}
          >
            {p.services[id]}
          </button>
        ))}
      </div>

      <div className="mt-4 grid lg:grid-cols-[1fr_360px] gap-4 sm:gap-6 items-start">
        <Panel title={p.services[service]} className="print:hidden">
          <p className="-mt-1 mb-4 text-[13px] text-text-secondary">{p.serviceSubs[service]}</p>
          <form onSubmit={submit} className="space-y-4">
            {body}
            <ErrorText text={error} />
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
                [p.paidTo, receipt.description ?? receipt.tillNumber ?? receipt.recipientPhone ?? "—"],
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
