"use client";

/**
 * Portal building blocks (ADR-014). Hairline borders, rounded-lg/xl, Geist Mono tabular figures.
 * Status is a coloured dot + text, not a pill (design prefs).
 */
import React from "react";
import { BRAND_INFO } from "@/config/brand";
import { useLanguage } from "@/i18n/LanguageContext";
import type { PaymentRail, Transaction, TransactionStatus } from "@/types/fintech";

export const fieldInput =
  "w-full h-11 px-3.5 rounded-lg border border-border-subtle bg-white text-[16px] sm:text-[14px] text-brand-navy focus:outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20";
export const fieldLabel = "block text-[12px] font-medium text-text-secondary mb-1";
export const primaryBtn =
  "h-11 px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-dark disabled:opacity-60 text-white font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors";

export const tzs = (n: number) => n.toLocaleString("en-US");

export const fmtDate = (iso: string, lang: "en" | "sw") =>
  iso
    ? new Intl.DateTimeFormat(lang === "sw" ? "sw-TZ" : "en-GB", {
        timeZone: "Africa/Dar_es_Salaam",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso))
    : "—";

export const fmtMonth = (yyyyMm: string, lang: "en" | "sw") =>
  new Intl.DateTimeFormat(lang === "sw" ? "sw-TZ" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${yyyyMm}-01T00:00:00Z`),
  );

export const railName = (id: PaymentRail | string) => BRAND_INFO.supportedRails.find((r) => r.id === id)?.name ?? id;
export const railColor = (id: PaymentRail | string) => BRAND_INFO.supportedRails.find((r) => r.id === id)?.color ?? "#64748B";

export const PageHead: React.FC<{ title: string; sub: string; aside?: React.ReactNode }> = ({ title, sub, aside }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
    <div>
      <h1 className="font-heading font-extrabold text-[26px] sm:text-[32px] leading-tight tracking-[-0.02em]">{title}</h1>
      <p className="mt-1 text-[14px] text-text-secondary max-w-2xl">{sub}</p>
    </div>
    {aside}
  </div>
);

export const Panel: React.FC<{ title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, action, children, className = "" }) => (
  <section className={`rounded-xl border border-border-subtle bg-white shadow-[var(--shadow-architectural)] ${className}`}>
    {title && (
      <header className="flex items-center justify-between gap-3 px-4 sm:px-5 h-12 border-b border-border-subtle">
        <h2 className="font-heading font-bold text-[15px]">{title}</h2>
        {action}
      </header>
    )}
    <div className="p-4 sm:p-5">{children}</div>
  </section>
);

export const Stat: React.FC<{ label: string; value: string; sub?: string; accent?: boolean }> = ({ label, value, sub, accent }) => (
  <div className={`rounded-xl border p-4 sm:p-5 ${accent ? "bg-brand-navy border-brand-navy text-white" : "bg-white border-border-subtle"}`}>
    <p className={`text-[12px] ${accent ? "text-white/60" : "text-text-muted"}`}>{label}</p>
    <p className="mt-1.5 font-mono tabular-nums text-[22px] sm:text-[26px] font-medium leading-none">{value}</p>
    {sub && <p className={`mt-2 text-[12px] font-mono ${accent ? "text-white/50" : "text-text-muted"}`}>{sub}</p>}
  </div>
);

const statusTone: Record<string, string> = {
  SUCCESS: "text-status-success",
  SETTLED: "text-status-success",
  PENDING: "text-status-pending",
  SENDING_PUSH: "text-status-pending",
  AWAITING_PIN: "text-status-pending",
  PROCESSING: "text-status-pending",
  FAILED: "text-status-error",
  REVERSED: "text-status-error",
};

export const Status: React.FC<{ code: string; label: string }> = ({ code, label }) => (
  <span className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${statusTone[code] ?? "text-text-muted"}`}>
    <span className="h-1.5 w-1.5 rounded-full bg-current" />
    {label}
  </span>
);

export const RailSelect: React.FC<{ value: PaymentRail; onChange: (r: PaymentRail) => void; label: string }> = ({ value, onChange, label }) => (
  <fieldset>
    <legend className={fieldLabel}>{label}</legend>
    <div className="grid grid-cols-5 gap-1.5">
      {BRAND_INFO.supportedRails.map((r) => (
        <label
          key={r.id}
          className={`h-11 rounded-lg border grid place-items-center cursor-pointer text-[11px] sm:text-[12px] font-medium text-center leading-tight px-1 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-primary ${
            value === r.id ? "border-brand-primary bg-brand-primary/5 text-brand-navy" : "border-border-subtle text-text-secondary hover:border-text-muted"
          }`}
        >
          <input type="radio" className="sr-only" name="rail" checked={value === r.id} onChange={() => onChange(r.id as PaymentRail)} />
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full shrink-0" style={{ background: r.color }} />
            {r.name.replace("Vodacom ", "").replace(" Direct", "").replace("Mix by ", "")}
          </span>
        </label>
      ))}
    </div>
  </fieldset>
);

export const PhoneInput: React.FC<{ id: string; label: string; value: string; onChange: (v: string) => void; required?: boolean }> = ({ id, label, value, onChange, required = true }) => (
  <div>
    <label htmlFor={id} className={fieldLabel}>{label}</label>
    <div className="flex">
      <span className="h-11 px-2.5 grid place-items-center rounded-l-lg border border-r-0 border-border-subtle bg-bg-canvas font-mono text-[13px] text-text-muted">+255</span>
      <input id={id} type="tel" inputMode="tel" required={required} value={value} onChange={(e) => onChange(e.target.value)}
        className={`${fieldInput} rounded-l-none font-mono`} />
    </div>
  </div>
);

export const AmountInput: React.FC<{ id: string; label: string; value: string; onChange: (v: string) => void; min?: number }> = ({ id, label, value, onChange, min = 100 }) => (
  <div>
    <label htmlFor={id} className={fieldLabel}>{label}</label>
    <input id={id} inputMode="numeric" required value={value} min={min}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} className={`${fieldInput} font-mono tabular-nums`} />
  </div>
);

export const ErrorText: React.FC<{ text: string }> = ({ text }) =>
  text ? <p role="alert" className="text-[13px] text-status-error">{text}</p> : null;

export const Empty: React.FC<{ text: string }> = ({ text }) => (
  <p className="py-8 text-center text-[14px] text-text-muted">{text}</p>
);

/** Transaction ledger. Table on desktop, stacked rows on mobile. */
export const LedgerTable: React.FC<{ rows: Transaction[]; showMdr?: boolean; empty: string }> = ({ rows, showMdr, empty }) => {
  const { dict, language } = useLanguage();
  const l = dict.app.ledger;
  const cat = dict.app.categories;
  const st = dict.app.statuses;
  if (!rows.length) return <Empty text={empty} />;
  return (
    <>
      <ul className="sm:hidden divide-y divide-border-subtle -my-2">
        {rows.map((r) => (
          <li key={r.id} className="py-3 flex items-start gap-3">
            <span className="mt-1.5 h-2 w-2 rounded-full shrink-0" style={{ background: railColor(r.rail) }} />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium truncate">{cat[r.category]}</p>
              <p className="font-mono text-[11px] text-text-muted truncate">{r.reference} · {fmtDate(r.createdAt, language)}</p>
            </div>
            <div className="text-right">
              <p className="font-mono tabular-nums text-[14px]">{tzs(r.grossAmountTzs)}</p>
              <Status code={r.status} label={st[r.status as TransactionStatus]} />
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden sm:block overflow-x-auto -mx-5">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-text-muted text-[11px] uppercase tracking-[0.06em]">
              <th className="font-medium px-5 pb-2">{l.date}</th>
              <th className="font-medium pb-2">{l.ref}</th>
              <th className="font-medium pb-2">{l.category}</th>
              <th className="font-medium pb-2">{l.rail}</th>
              <th className="font-medium pb-2 text-right">{l.amount}</th>
              {showMdr && <th className="font-medium pb-2 text-right">{l.fee}</th>}
              {showMdr && <th className="font-medium pb-2 text-right">{l.net}</th>}
              <th className="font-medium px-5 pb-2 text-right">{l.status}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle border-t border-border-subtle">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-5 py-2.5 whitespace-nowrap text-text-secondary">{fmtDate(r.createdAt, language)}</td>
                <td className="py-2.5 font-mono text-[12px]">{r.reference}</td>
                <td className="py-2.5">{cat[r.category]}</td>
                <td className="py-2.5 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: railColor(r.rail) }} />
                    {railName(r.rail)}
                  </span>
                </td>
                <td className="py-2.5 text-right font-mono tabular-nums">{tzs(r.grossAmountTzs)}</td>
                {showMdr && <td className="py-2.5 text-right font-mono tabular-nums text-text-muted">{tzs(r.mdrFeeTzs)}</td>}
                {showMdr && <td className="py-2.5 text-right font-mono tabular-nums">{tzs(r.netAmountTzs)}</td>}
                <td className="px-5 py-2.5 text-right"><Status code={r.status} label={st[r.status as TransactionStatus]} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};
