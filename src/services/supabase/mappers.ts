/**
 * Row (snake_case, Postgres) -> domain (camelCase, src/types/fintech.ts) mappers.
 */
import type { MerchantTill, SettlementSummary, Transaction, UserSession, VoucherBatch, WakalaFloat } from "@/types/fintech";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export const toTransaction = (r: Row): Transaction => ({
  id: r.id,
  reference: r.reference,
  rail: r.rail,
  category: r.category,
  grossAmountTzs: Number(r.gross_amount_tzs),
  mdrRatePercent: Number(r.mdr_rate_percent),
  mdrFeeTzs: Number(r.mdr_fee_tzs),
  netAmountTzs: Number(r.net_amount_tzs),
  status: r.status,
  customerPhone: r.customer_phone,
  customerName: r.customer_name ?? undefined,
  recipientPhone: r.recipient_phone ?? undefined,
  tillNumber: r.till_number ?? undefined,
  agentCode: r.agent_code ?? undefined,
  description: r.description ?? undefined,
  createdAt: r.created_at,
  settledAt: r.settled_at ?? undefined,
});

export const toTill = (r: Row, month?: Row): MerchantTill => ({
  tillNumber: r.till_number,
  businessName: r.business_name,
  vertical: r.vertical,
  billablePrefix: r.billable_prefix,
  mdrRatePercent: Number(r.mdr_rate_percent) as MerchantTill["mdrRatePercent"],
  monthlyGrossTzs: Number(month?.gross_collections_tzs ?? 0),
  monthlyMdrTzs: Number(month?.total_mdr_fee_tzs ?? 0),
  nextSettlementDate: month?.settlement_date ?? endOfMonthIso(),
  status: r.status,
  bankAccountMasked: r.bank_account_masked ?? undefined,
});

export const toFloat = (r: Row): WakalaFloat => ({
  agentCode: r.agent_code,
  agentName: r.agent_name,
  floatBalanceTzs: Number(r.float_balance_tzs),
  commissionEarnedTzs: Number(r.commission_earned_tzs),
  totalVouchersVended: Number(r.total_vouchers_vended),
  lastTopUpDate: r.last_top_up_at ?? "",
  tier: r.tier,
});

export const toVoucher = (r: Row): VoucherBatch => ({
  id: r.id,
  serialNumber: r.serial_number,
  pinMasked: r.pin_masked,
  denominationTzs: Number(r.denomination_tzs),
  network: r.network,
  status: r.status,
  issuedAt: r.issued_at,
  soldToPhone: r.sold_to_phone ?? undefined,
  agentCode: r.agent_code,
});

export const toSettlement = (r: Row): SettlementSummary => ({
  id: `${r.till_number}_${r.cycle_month}`,
  cycleMonth: String(r.cycle_month).slice(0, 7),
  tillNumber: r.till_number,
  businessName: r.business_name,
  grossCollectionsTzs: Number(r.gross_collections_tzs),
  mdrPercent: Number(r.mdr_percent),
  totalMdrFeeTzs: Number(r.total_mdr_fee_tzs),
  netSettlementTzs: Number(r.net_settlement_tzs),
  status: r.status,
  settlementDate: r.settlement_date,
  payoutAccount: r.payout_account,
  transactionCount: Number(r.transaction_count),
});

export const toSession = (p: Row, extras: { tillNumber?: string; agentCode?: string; floatTzs?: number }): UserSession => ({
  id: p.id,
  fullName: p.full_name,
  phone: p.phone,
  role: p.role,
  merchantVertical: p.merchant_vertical ?? undefined,
  businessName: p.business_name ?? undefined,
  tillNumber: extras.tillNumber,
  agentCode: extras.agentCode,
  walletBalanceTzs: p.role === "WAKALA" ? extras.floatTzs ?? 0 : Number(p.wallet_balance_tzs),
});

/** Last day of the current month in Dar es Salaam (YYYY-MM-DD). */
export function endOfMonthIso(): string {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit" })
    .format(new Date()).split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Current settlement month in Dar es Salaam (YYYY-MM). */
export function currentMonthIso(): string {
  return endOfMonthIso().slice(0, 7);
}
