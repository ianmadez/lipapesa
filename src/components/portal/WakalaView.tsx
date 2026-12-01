"use client";

/** /portal/wakala — float top-up, voucher batch dispenser, inventory. */
import React, { useCallback, useEffect, useState } from "react";
import { paymentService, wakalaService } from "@/services";
import { useLanguage } from "@/i18n/LanguageContext";
import { AUTH_CONFIG, toE164 } from "@/config/auth";
import { FLOAT_MIN_TOP_UP_TZS, VOUCHER_DENOMINATIONS_TZS, VOUCHER_MAX_QUANTITY, VOUCHER_NETWORKS } from "@/config/vouchers";
import type { PaymentRail, Transaction, VoucherBatch, WakalaFloat } from "@/types/fintech";
import { RoleGate, usePortal } from "./PortalShell";
import { AmountInput, Empty, ErrorText, LedgerTable, PageHead, Panel, PhoneInput, RailSelect, Stat, Status, fieldInput, fieldLabel, fmtDate, primaryBtn, tzs } from "./ui";

const Inner: React.FC = () => {
  const { session, refresh } = usePortal();
  const { dict, language } = useLanguage();
  const w = dict.app.wakala;
  const agentCode = session.agentCode!;
  const [float, setFloat] = useState<WakalaFloat | null>(null);
  const [inventory, setInventory] = useState<VoucherBatch[]>([]);
  const [ledger, setLedger] = useState<Transaction[]>([]);

  const load = useCallback(async () => {
    const [f, inv, tx] = await Promise.all([
      wakalaService.getFloatBalance(agentCode),
      wakalaService.getInventory(agentCode),
      paymentService.getTransactions({ agentCode, limit: 20 }),
    ]);
    setFloat(f);
    setInventory(inv);
    setLedger(tx);
  }, [agentCode]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch; state is set after the request resolves
    load().catch(() => {});
  }, [load]);

  // Top-up
  const [rail, setRail] = useState<PaymentRail>("MPESA");
  const [fundPhone, setFundPhone] = useState(session.phone.replace(/^\+255/, ""));
  const [topUp, setTopUp] = useState("");
  const [topBusy, setTopBusy] = useState(false);
  const [topErr, setTopErr] = useState("");

  const doTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const phone = toE164(fundPhone);
    if (!AUTH_CONFIG.phonePattern.test(phone)) return setTopErr(dict.app.auth.errPhone);
    setTopBusy(true);
    setTopErr("");
    try {
      await wakalaService.topUpFloat({ agentCode, amountTzs: Number(topUp), rail, fundingPhone: phone });
      setTopUp("");
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setTopErr(err instanceof Error ? err.message : dict.app.auth.errGeneric);
    } finally {
      setTopBusy(false);
    }
  };

  // Vend
  const [network, setNetwork] = useState<string>(VOUCHER_NETWORKS[0]);
  const [denom, setDenom] = useState<number>(VOUCHER_DENOMINATIONS_TZS[3]);
  const [qty, setQty] = useState("1");
  const [buyer, setBuyer] = useState("");
  const [vendBusy, setVendBusy] = useState(false);
  const [vendErr, setVendErr] = useState("");
  const [lastBatch, setLastBatch] = useState<VoucherBatch[]>([]);
  const cost = denom * (Number(qty) || 0);

  const doVend = async (e: React.FormEvent) => {
    e.preventDefault();
    let customerPhone: string | undefined;
    if (buyer.trim()) {
      customerPhone = toE164(buyer);
      if (!AUTH_CONFIG.phonePattern.test(customerPhone)) return setVendErr(dict.app.auth.errPhone);
    }
    setVendBusy(true);
    setVendErr("");
    try {
      setLastBatch(await wakalaService.vendVouchers({ agentCode, network, denominationTzs: denom, quantity: Number(qty), customerPhone }));
      setBuyer("");
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setVendErr(err instanceof Error ? err.message : dict.app.auth.errGeneric);
    } finally {
      setVendBusy(false);
    }
  };

  return (
    <>
      <PageHead title={w.title} sub={w.sub} />
      <div className="grid sm:grid-cols-3 gap-3 sm:gap-4">
        <Stat accent label={dict.app.overview.float} value={tzs(float?.floatBalanceTzs ?? 0)} sub={`${w.lastTopUp}: ${float?.lastTopUpDate ? fmtDate(float.lastTopUpDate, language) : "—"}`} />
        <Stat label={dict.app.overview.commission} value={tzs(float?.commissionEarnedTzs ?? 0)} sub="TZS" />
        <Stat label={dict.app.overview.vouchers} value={tzs(float?.totalVouchersVended ?? 0)} sub={`${w.tier}: ${float?.tier ?? "—"} · ${agentCode}`} />
      </div>

      <div className="mt-6 grid lg:grid-cols-2 gap-4 sm:gap-6 items-start">
        <Panel title={w.vend}>
          <form onSubmit={doVend} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="net" className={fieldLabel}>{w.network}</label>
                <select id="net" value={network} onChange={(e) => setNetwork(e.target.value)} className={fieldInput}>
                  {VOUCHER_NETWORKS.map((n) => <option key={n}>{n}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="den" className={fieldLabel}>{w.denomination}</label>
                <select id="den" value={denom} onChange={(e) => setDenom(Number(e.target.value))} className={`${fieldInput} font-mono`}>
                  {VOUCHER_DENOMINATIONS_TZS.map((d) => <option key={d} value={d}>{tzs(d)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="qty" className={fieldLabel}>{w.quantity}</label>
                <input id="qty" type="number" min={1} max={VOUCHER_MAX_QUANTITY} required value={qty} onChange={(e) => setQty(e.target.value)} className={`${fieldInput} font-mono`} />
              </div>
              <PhoneInput id="buyer" label={w.buyerPhone} value={buyer} onChange={setBuyer} required={false} />
            </div>
            <div className="flex items-center justify-between rounded-lg bg-bg-canvas border border-border-subtle px-4 h-12">
              <span className="text-[13px] text-text-muted">{w.total}</span>
              <span className="font-mono tabular-nums text-[16px]">TZS {tzs(cost)}</span>
            </div>
            <ErrorText text={vendErr} />
            <button type="submit" disabled={vendBusy || cost <= 0} className={`${primaryBtn} w-full`}>{vendBusy ? dict.common.loading : w.vendSubmit}</button>
            {lastBatch.length > 0 && (
              <ul className="rounded-lg border border-status-success/30 bg-status-success/5 divide-y divide-status-success/15">
                {lastBatch.map((v) => (
                  <li key={v.id} className="px-3 py-2 flex justify-between font-mono text-[12px]">
                    <span>{v.serialNumber}</span><span>{v.pinMasked}</span>
                  </li>
                ))}
              </ul>
            )}
          </form>
        </Panel>

        <Panel title={w.topUp}>
          <form onSubmit={doTopUp} className="space-y-4">
            <RailSelect value={rail} onChange={setRail} label={dict.app.pay.payFrom} />
            <div className="grid sm:grid-cols-2 gap-3">
              <PhoneInput id="fund" label={w.fundingPhone} value={fundPhone} onChange={setFundPhone} />
              <AmountInput id="topup" label={dict.app.pay.amount} value={topUp} onChange={setTopUp} min={FLOAT_MIN_TOP_UP_TZS} />
            </div>
            <ErrorText text={topErr} />
            <button type="submit" disabled={topBusy || !topUp} className={`${primaryBtn} w-full`}>{topBusy ? dict.common.loading : w.topUpSubmit}</button>
          </form>
        </Panel>
      </div>

      <div className="mt-6 grid lg:grid-cols-2 gap-4 sm:gap-6 items-start">
        <Panel title={w.inventory}>
          {inventory.length === 0 ? (
            <Empty text={w.emptyInventory} />
          ) : (
            <ul className="divide-y divide-border-subtle -my-2 max-h-[420px] overflow-y-auto">
              {inventory.map((v) => (
                <li key={v.id} className="py-2.5 grid grid-cols-[1fr_auto] gap-x-3 text-[13px]">
                  <span className="font-mono truncate">{v.serialNumber}</span>
                  <span className="font-mono tabular-nums text-right">{tzs(v.denominationTzs)}</span>
                  <span className="text-[12px] text-text-muted">{v.network} · <span className="font-mono">{v.pinMasked}</span></span>
                  <span className="text-right"><Status code={v.status === "SOLD" ? "SETTLED" : "PENDING"} label={v.status === "SOLD" ? w.sold : w.available} /></span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={dict.app.overview.recent}>
          <LedgerTable rows={ledger} empty={dict.app.overview.empty} />
        </Panel>
      </div>
    </>
  );
};

export const WakalaView: React.FC = () => (
  <RoleGate role="WAKALA">
    <Inner />
  </RoleGate>
);
