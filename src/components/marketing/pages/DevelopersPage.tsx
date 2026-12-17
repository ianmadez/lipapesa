"use client";

/**
 * /developers sandbox preview (Phase 3, docs/04-DEVELOPER-PORTAL-SPEC.md).
 * Everything runs in the browser: keys, requests and responses are simulated. No network calls.
 */
import React, { useMemo, useState } from "react";
import { useLanguage } from "@/i18n/LanguageContext";
import { BRAND_INFO, BRAND_METRICS } from "@/config/brand";
import { IconCheck, IconCode, IconLock, IconSend } from "@/components/ui/icons";
import { PageShell } from "@/components/marketing/Placeholder";
import { Wrap, SectionHead, PageHero, PrimaryCta, SecondaryCta, CtaBand } from "@/components/marketing/PageKit";

const BASE_URL = "https://sandbox.api.lipapesa.co.tz/v1";
const MDR = BRAND_METRICS.defaultMdrPercent / 100;

type EndpointId = "stk" | "visa" | "vend" | "mdr";
type Tab = "curl" | "ts" | "webhook";
type Params = { amount: number; phone: string; rail: string; month: string; product: string; qty: number };

const ENDPOINTS: { id: EndpointId; method: "POST" | "GET"; path: string; sdk: string }[] = [
  { id: "stk", method: "POST", path: "/collections/stk-push", sdk: "collections.stkPush" },
  { id: "visa", method: "POST", path: "/collections/visa-checkout", sdk: "collections.visaCheckout" },
  { id: "vend", method: "POST", path: "/vouchers/vend", sdk: "vouchers.vend" },
  { id: "mdr", method: "GET", path: "/settlements/mdr-summary", sdk: "settlements.mdrSummary" },
];

const WALLET_RAILS = BRAND_INFO.supportedRails.filter((r) => r.id !== "VISA");
const PRODUCTS = ["AIRTIME_VODACOM", "AIRTIME_AIRTEL", "VOUCHER_WIFI_1GB", "VOUCHER_FIBER_DAY"];

const rand = (n: number, chars = "abcdef0123456789") => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
const fee = (gross: number) => Math.round(gross * MDR);
const thisMonth = () => new Date().toISOString().slice(0, 7);

/** Request body per endpoint. GET endpoints use query params instead. */
function requestBody(id: EndpointId, p: Params): Record<string, unknown> | null {
  if (id === "stk") return { amount_tzs: p.amount, phone: p.phone, rail: p.rail, reference: "INV-1042", callback_url: "https://shop.example.co.tz/hooks/lipapesa" };
  if (id === "visa") return { amount_tzs: p.amount, currency: "TZS", card_token: "tok_visa_4242", reference: "INV-1042", return_url: "https://shop.example.co.tz/paid" };
  if (id === "vend") return { product: p.product, quantity: p.qty, face_value_tzs: p.amount, agent_code: "WK-20931" };
  return null;
}

function responseBody(id: EndpointId, p: Params): Record<string, unknown> {
  const now = new Date().toISOString();
  if (id === "stk" || id === "visa") {
    return {
      id: `txn_${rand(16)}`,
      status: id === "stk" ? "PENDING_CUSTOMER" : "AUTHORISED",
      rail: id === "stk" ? p.rail : "VISA",
      amount_tzs: p.amount,
      mdr_rate_percent: BRAND_METRICS.defaultMdrPercent,
      mdr_fee_tzs: fee(p.amount),
      net_settlement_tzs: p.amount - fee(p.amount),
      reference: "INV-1042",
      created_at: now,
    };
  }
  if (id === "vend") {
    return {
      batch_id: `vb_${rand(12)}`,
      product: p.product,
      quantity: p.qty,
      total_tzs: p.amount * p.qty,
      vouchers: Array.from({ length: Math.min(p.qty, 3) }, () => ({ pin: rand(12, "0123456789"), serial: `SN${rand(8, "0123456789")}` })),
      truncated: p.qty > 3,
      created_at: now,
    };
  }
  const gross = BRAND_METRICS.demoMonthlyGrossTzs;
  return {
    month: p.month,
    gross_collections_tzs: gross,
    mdr_rate_percent: BRAND_METRICS.defaultMdrPercent,
    mdr_fee_tzs: fee(gross),
    net_settlement_tzs: gross - fee(gross),
    transactions: 1873,
    payout: { status: "SCHEDULED", rail: "BANK_TRANSFER", date: `${p.month}-28` },
  };
}

function webhookEvent(id: EndpointId, p: Params): Record<string, unknown> {
  if (id === "mdr") {
    const gross = BRAND_METRICS.demoMonthlyGrossTzs;
    return { type: "settlement.monthly_closed", id: `evt_${rand(14)}`, data: { month: p.month, gross_collections_tzs: gross, mdr_fee_tzs: fee(gross), net_settlement_tzs: gross - fee(gross) } };
  }
  if (id === "vend") return { type: "voucher.batch_issued", id: `evt_${rand(14)}`, data: { product: p.product, quantity: p.qty, total_tzs: p.amount * p.qty } };
  return {
    type: "payment.succeeded",
    id: `evt_${rand(14)}`,
    data: { rail: id === "visa" ? "VISA" : p.rail, amount_tzs: p.amount, mdr_fee_tzs: fee(p.amount), net_settlement_tzs: p.amount - fee(p.amount), reference: "INV-1042" },
  };
}

function snippet(tab: Tab, id: EndpointId, p: Params, key: string): string {
  const ep = ENDPOINTS.find((e) => e.id === id)!;
  const k = key || "lp_test_…";
  const body = requestBody(id, p);
  if (tab === "webhook") {
    return `POST https://shop.example.co.tz/hooks/lipapesa\nContent-Type: application/json\nX-LipaPesa-Signature: t=${Math.floor(Date.now() / 1000)},v1=${rand(64)}\n\n${JSON.stringify(webhookEvent(id, p), null, 2)}`;
  }
  if (tab === "curl") {
    if (!body) return `curl "${BASE_URL}${ep.path}?month=${p.month}" \\\n  -H "Authorization: Bearer ${k}"`;
    return `curl -X POST "${BASE_URL}${ep.path}" \\\n  -H "Authorization: Bearer ${k}" \\\n  -H "Content-Type: application/json" \\\n  -H "Idempotency-Key: ${rand(8)}" \\\n  -d '${JSON.stringify(body)}'`;
  }
  const args = body ? JSON.stringify(body, null, 2).replace(/"([a-z_]+)":/g, "$1:") : `{ month: "${p.month}" }`;
  return `import { LipaPesa } from "@lipapesa/node";\n\nconst lipa = new LipaPesa({ apiKey: process.env.LIPAPESA_KEY! }); // ${k.slice(0, 12)}…\n\nconst result = await lipa.${ep.sdk}(${args});`;
}

/** Minimal JSON / code highlighter: strings, numbers, keys, booleans. */
const Highlight: React.FC<{ code: string }> = ({ code }) => {
  const parts = code.split(/("(?:[^"\\]|\\.)*"(?=\s*:)|"(?:[^"\\]|\\.)*"|\b\d+(?:\.\d+)?\b|\btrue\b|\bfalse\b|\bnull\b)/g);
  return (
    <>
      {parts.map((t, i) => {
        if (i % 2 === 0) return <React.Fragment key={i}>{t}</React.Fragment>;
        const isKey = /^".*"$/.test(t) && /^\s*:/.test(parts[i + 1] ?? "");
        const cls = isKey ? "text-sky-300" : t.startsWith('"') ? "text-emerald-300" : /^(true|false|null)$/.test(t) ? "text-violet-300" : "text-amber-300";
        return <span key={i} className={cls}>{t}</span>;
      })}
    </>
  );
};

const CopyButton: React.FC<{ text: string; label: string; done: string; dark?: boolean }> = ({ text, label, done, dark }) => {
  const [ok, setOk] = useState(false);
  const go = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setOk(true);
      setTimeout(() => setOk(false), 1500);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  };
  return (
    <button
      type="button"
      onClick={go}
      className={`h-8 px-3 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
        dark ? "text-white/70 hover:text-white border border-white/15 hover:border-white/40" : "border border-border-subtle bg-white hover:border-brand-primary text-brand-navy"
      }`}
    >
      {ok && <IconCheck size={13} />} {ok ? done : label}
    </button>
  );
};

const Console: React.FC<{ title: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, aside, children, className = "" }) => (
  <div className={`rounded-xl bg-brand-navy text-white/85 overflow-hidden border border-white/10 ${className}`}>
    <div className="h-11 px-4 flex items-center justify-between gap-3 border-b border-white/10">
      <div className="font-mono text-[12px] text-white/60 truncate">{title}</div>
      {aside}
    </div>
    {children}
  </div>
);

const inputCls =
  "w-full h-10 px-3 rounded-lg border border-border-subtle bg-white text-[16px] sm:text-[14px] text-brand-navy focus:outline-none focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20";
const labelCls = "block text-[12px] font-medium text-text-secondary mb-1";

export default function DevelopersPage() {
  const { dict } = useLanguage();
  const d = dict.pages.developers;
  const [key, setKey] = useState("");
  const [endpoint, setEndpoint] = useState<EndpointId>("stk");
  const [tab, setTab] = useState<Tab>("curl");
  const [params, setParams] = useState<Params>({ amount: 25000, phone: "+255754000111", rail: "MPESA", month: thisMonth(), product: PRODUCTS[0], qty: 5 });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ status: number; ms: number; body: string } | null>(null);
  const [event, setEvent] = useState<"succeeded" | "closed">("succeeded");

  const ep = ENDPOINTS.find((e) => e.id === endpoint)!;
  const code = useMemo(() => snippet(tab, endpoint, params, key), [tab, endpoint, params, key]);
  const set = <K extends keyof Params>(k: K, v: Params[K]) => setParams((p) => ({ ...p, [k]: v }));

  const pick = (id: EndpointId) => {
    setEndpoint(id);
    setResult(null);
  };

  const simulate = () => {
    setBusy(true);
    setResult(null);
    const started = performance.now();
    setTimeout(() => {
      const ms = Math.round(performance.now() - started);
      if (!key) {
        setResult({ status: 401, ms, body: JSON.stringify({ error: { code: "unauthorized", message: "Missing or invalid API key." } }, null, 2) });
      } else {
        setResult({ status: endpoint === "stk" ? 202 : 200, ms, body: JSON.stringify(responseBody(endpoint, params), null, 2) });
      }
      setBusy(false);
    }, 450 + Math.random() * 300);
  };

  const sampleEvent = JSON.stringify(webhookEvent(event === "succeeded" ? "stk" : "mdr", params), null, 2);
  const verifyCode = `import crypto from "node:crypto";

// rawBody: the exact bytes received. Do not re-serialise the JSON.
export function verify(rawBody: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  const expected = crypto.createHmac("sha256", secret).update(\`\${parts.t}.\${rawBody}\`).digest("hex");
  const fresh = Math.abs(Date.now() / 1000 - Number(parts.t)) < 300;
  return fresh && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1));
}`;

  return (
    <PageShell>
      <PageHero
        kicker={d.kicker}
        title={d.title}
        sub={d.sub}
        actions={
          <>
            <PrimaryCta href="#explorer">{d.explorerKicker}</PrimaryCta>
            <SecondaryCta href="/signup?role=MERCHANT">{dict.nav.signup}</SecondaryCta>
          </>
        }
        aside={
          <div className="space-y-4">
            <div className="rounded-xl border border-border-subtle bg-white p-4 sm:p-5 shadow-[var(--shadow-architectural)]">
              <p className={labelCls}>{d.baseUrl}</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 min-w-0 truncate font-mono text-[13px] text-brand-navy bg-bg-canvas border border-border-subtle rounded-md h-10 px-3 flex items-center">{BASE_URL}</code>
                <CopyButton text={BASE_URL} label={d.copy} done={d.copied} />
              </div>
            </div>
            <div className="rounded-xl border border-border-subtle bg-white p-4 sm:p-5 shadow-[var(--shadow-architectural)]">
              <p className={labelCls}>{d.keyTitle}</p>
              {key ? (
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate font-mono text-[13px] text-brand-navy bg-bg-canvas border border-border-subtle rounded-md h-10 px-3 flex items-center">{key}</code>
                  <CopyButton text={key} label={d.copy} done={d.copied} />
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => setKey(`lp_test_${rand(32, "abcdefghijklmnopqrstuvwxyz0123456789")}`)}
                className={`${key ? "mt-3" : ""} h-10 px-4 rounded-lg bg-brand-primary hover:bg-brand-primary-dark text-white text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors`}
              >
                <IconLock size={15} /> {key ? d.keyRegenerate : d.keyGenerate}
              </button>
              <p className="mt-3 text-[12px] text-text-muted">{d.keyHint}</p>
            </div>
          </div>
        }
      />

      <section id="explorer" className="py-16 sm:py-24 scroll-mt-20">
        <Wrap>
          <SectionHead n="01" kicker={d.explorerKicker} title={d.explorerTitle} sub={d.explorerSub} />
          <div className="mt-10 grid lg:grid-cols-[320px_1fr] gap-6">
            <div className="space-y-2">
              {ENDPOINTS.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => pick(e.id)}
                  aria-pressed={endpoint === e.id}
                  className={`w-full text-left rounded-xl border p-3.5 cursor-pointer transition-colors ${
                    endpoint === e.id ? "border-brand-primary bg-white shadow-[var(--shadow-architectural)]" : "border-border-subtle bg-white/60 hover:border-brand-primary/50"
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono text-[12px]">
                    <span className={e.method === "GET" ? "text-status-success font-semibold" : "text-brand-primary font-semibold"}>{e.method}</span>
                    <span className="text-brand-navy truncate">/v1{e.path}</span>
                  </div>
                  <p className="mt-1 text-[13px] text-text-secondary">{d.endpoints[e.id]}</p>
                </button>
              ))}

              <div className="rounded-xl border border-border-subtle bg-white p-4 mt-4 grid grid-cols-2 gap-3">
                {endpoint === "mdr" ? (
                  <div className="col-span-2">
                    <label htmlFor="dx-month" className={labelCls}>{d.fieldMonth}</label>
                    <input id="dx-month" type="month" value={params.month} onChange={(e) => set("month", e.target.value || thisMonth())} className={inputCls} />
                  </div>
                ) : (
                  <>
                    <div className={endpoint === "vend" ? "" : "col-span-2"}>
                      <label htmlFor="dx-amount" className={labelCls}>{d.fieldAmount}</label>
                      <input id="dx-amount" type="number" min={100} step={100} value={params.amount} onChange={(e) => set("amount", Math.max(0, Number(e.target.value) || 0))} className={inputCls} />
                    </div>
                    {endpoint === "vend" && (
                      <div>
                        <label htmlFor="dx-qty" className={labelCls}>{d.fieldQty}</label>
                        <input id="dx-qty" type="number" min={1} max={500} value={params.qty} onChange={(e) => set("qty", Math.min(500, Math.max(1, Number(e.target.value) || 1)))} className={inputCls} />
                      </div>
                    )}
                    {endpoint === "stk" && (
                      <>
                        <div>
                          <label htmlFor="dx-phone" className={labelCls}>{d.fieldPhone}</label>
                          <input id="dx-phone" value={params.phone} onChange={(e) => set("phone", e.target.value)} className={inputCls} />
                        </div>
                        <div>
                          <label htmlFor="dx-rail" className={labelCls}>{d.fieldRail}</label>
                          <select id="dx-rail" value={params.rail} onChange={(e) => set("rail", e.target.value)} className={inputCls}>
                            {WALLET_RAILS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                          </select>
                        </div>
                      </>
                    )}
                    {endpoint === "vend" && (
                      <div className="col-span-2">
                        <label htmlFor="dx-product" className={labelCls}>{d.fieldProduct}</label>
                        <select id="dx-product" value={params.product} onChange={(e) => set("product", e.target.value)} className={inputCls}>
                          {PRODUCTS.map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="min-w-0 space-y-4">
              <Console
                title={
                  <div className="flex gap-1" role="tablist">
                    {(["curl", "ts", "webhook"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={tab === t}
                        onClick={() => setTab(t)}
                        className={`h-7 px-2.5 rounded-md cursor-pointer transition-colors ${tab === t ? "bg-white/10 text-white" : "text-white/55 hover:text-white"}`}
                      >
                        {t === "curl" ? d.tabCurl : t === "ts" ? d.tabTs : d.tabWebhook}
                      </button>
                    ))}
                  </div>
                }
                aside={<CopyButton text={code} label={d.copy} done={d.copied} dark />}
              >
                <pre className="p-4 sm:p-5 text-[12.5px] leading-relaxed font-mono overflow-x-auto"><Highlight code={code} /></pre>
              </Console>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={simulate}
                  disabled={busy}
                  className="h-11 px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-dark disabled:opacity-60 text-white text-[14px] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <IconSend size={15} /> {busy ? d.simulating : d.simulate}
                </button>
                <span className="font-mono text-[12px] text-text-muted">
                  {ep.method} /v1{ep.path}
                </span>
              </div>
              {!key && <p className="text-[13px] text-status-pending">{d.needKey}</p>}

              <Console
                title={
                  result ? (
                    <span>
                      <span className={result.status < 300 ? "text-emerald-300" : "text-rose-300"}>
                        {result.status} {result.status === 200 ? "OK" : result.status === 202 ? "Accepted" : "Unauthorized"}
                      </span>{" "}
                      · {result.ms} ms
                    </span>
                  ) : (
                    d.response
                  )
                }
              >
                <pre className="p-4 sm:p-5 text-[12.5px] leading-relaxed font-mono overflow-x-auto min-h-[180px]" aria-live="polite">
                  {result ? <Highlight code={result.body} /> : <span className="text-white/45">{busy ? d.simulating : d.responseIdle}</span>}
                </pre>
              </Console>
              <p className="text-[12px] text-text-muted">{d.sandboxNote}</p>
            </div>
          </div>
        </Wrap>
      </section>

      <section className="py-16 sm:py-24 border-t border-border-subtle bg-white">
        <Wrap>
          <SectionHead n="02" kicker={d.webhooksKicker} title={d.webhooksTitle} sub={d.webhooksSub} />
          <div className="mt-10 grid lg:grid-cols-2 gap-6">
            <Console
              title={
                <div className="flex gap-1" role="tablist">
                  {(["succeeded", "closed"] as const).map((ev) => (
                    <button
                      key={ev}
                      type="button"
                      role="tab"
                      aria-selected={event === ev}
                      onClick={() => setEvent(ev)}
                      className={`h-7 px-2.5 rounded-md cursor-pointer transition-colors ${event === ev ? "bg-white/10 text-white" : "text-white/55 hover:text-white"}`}
                    >
                      {d.events[ev]}
                    </button>
                  ))}
                </div>
              }
            >
              <pre className="p-4 sm:p-5 text-[12.5px] leading-relaxed font-mono overflow-x-auto">
                <span className="text-white/50">X-LipaPesa-Signature: t=1765958400,v1=5f2c…e91a{"\n\n"}</span>
                <Highlight code={sampleEvent} />
              </pre>
            </Console>
            <Console
              title={<span className="inline-flex items-center gap-2"><IconCode size={14} /> {d.verifyTitle}</span>}
              aside={<CopyButton text={verifyCode} label={d.copy} done={d.copied} dark />}
            >
              <pre className="p-4 sm:p-5 text-[12.5px] leading-relaxed font-mono overflow-x-auto"><Highlight code={verifyCode} /></pre>
            </Console>
          </div>
        </Wrap>
      </section>

      <CtaBand title={d.ctaTitle} sub={d.ctaSub} primaryHref="/signup?role=MERCHANT" secondaryHref="/products" />
    </PageShell>
  );
}
