"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { merchantService, paymentService, wakalaService } from "@/services";
import { useLanguage } from "@/i18n/LanguageContext";
import type { MerchantTill, Transaction, WakalaFloat } from "@/types/fintech";
import { IconArrow, IconReceipt, IconStore, IconTicket } from "@/components/ui/icons";
import { usePortal } from "./PortalShell";
import { LedgerTable, PageHead, Panel, Stat, fmtDate, tzs } from "./ui";

export const OverviewView: React.FC = () => {
  const { session } = usePortal();
  const { dict, language } = useLanguage();
  const o = dict.app.overview;
  const nav = dict.app.shell.nav;
  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [float, setFloat] = useState<WakalaFloat | null>(null);
  const [till, setTill] = useState<MerchantTill | null>(null);

  useEffect(() => {
    paymentService.getTransactions({ limit: 8 }).then(setRows).catch(() => setRows([]));
    if (session.role === "WAKALA" && session.agentCode) wakalaService.getFloatBalance(session.agentCode).then(setFloat).catch(() => {});
    if (session.role === "MERCHANT" && session.tillNumber) merchantService.getTill(session.tillNumber).then(setTill).catch(() => {});
  }, [session.role, session.agentCode, session.tillNumber]);

  const firstName = session.fullName.split(" ")[0];
  const stats: { label: string; value: string; sub?: string }[] =
    session.role === "WAKALA"
      ? [
          { label: o.float, value: tzs(float?.floatBalanceTzs ?? 0), sub: "TZS" },
          { label: o.commission, value: tzs(float?.commissionEarnedTzs ?? 0), sub: "TZS" },
          { label: o.vouchers, value: tzs(float?.totalVouchersVended ?? 0) },
        ]
      : session.role === "MERCHANT"
        ? [
            { label: o.monthCollections, value: tzs(till?.monthlyGrossTzs ?? 0), sub: "TZS" },
            { label: dict.app.merchant.fee, value: tzs(till?.monthlyMdrTzs ?? 0), sub: till ? `${till.mdrRatePercent}%` : undefined },
            {
              label: dict.app.merchant.settleOn,
              value: till ? fmtDate(`${till.nextSettlementDate}T12:00:00Z`, language).split(",")[0] : "—",
              sub: till?.tillNumber,
            },
          ]
        : [
            { label: o.balance, value: tzs(session.walletBalanceTzs), sub: "TZS" },
            { label: o.txCount, value: tzs(rows?.length ?? 0) },
            { label: dict.app.ledger.phone, value: session.phone },
          ];

  const quick = [
    { href: "/portal/pay?service=airtime", label: dict.app.pay.services.airtime, Icon: IconReceipt, show: true },
    { href: "/portal/pay?service=bills", label: dict.app.pay.services.bills, Icon: IconReceipt, show: true },
    { href: "/portal/wakala", label: nav.wakala, Icon: IconTicket, show: session.role === "WAKALA" },
    { href: "/portal/merchant", label: nav.merchant, Icon: IconStore, show: session.role === "MERCHANT" },
  ].filter((q) => q.show);

  return (
    <>
      <PageHead title={`${o.greeting} ${firstName}`} sub={dict.portal.overviewSubtitle} />
      <div className="grid sm:grid-cols-3 gap-3 sm:gap-4">
        {stats.map((s, i) => (
          <Stat key={s.label} label={s.label} value={s.value} sub={s.sub} accent={i === 0} />
        ))}
      </div>
      <div className="mt-6 grid lg:grid-cols-[1fr_280px] gap-4 sm:gap-6 items-start">
        <Panel title={o.recent}>
          {rows === null ? <p className="py-8 text-center text-text-muted text-[13px]">{dict.common.loading}</p> : <LedgerTable rows={rows} empty={o.empty} showMdr={session.role === "MERCHANT"} />}
        </Panel>
        <Panel title={o.quick}>
          <ul className="space-y-2">
            {quick.map(({ href, label, Icon }) => (
              <li key={href}>
                <Link href={href} className="h-12 px-3 rounded-lg border border-border-subtle flex items-center gap-3 text-[14px] hover:border-brand-primary hover:text-brand-primary transition-colors">
                  <Icon size={18} /> <span className="flex-1">{label}</span> <IconArrow size={14} />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
};
