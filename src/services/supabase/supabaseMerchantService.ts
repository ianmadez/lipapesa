/**
 * Supabase Merchant Collections Adapter. Settlement figures come from the `settlement_summaries` view.
 */
import { IMerchantService, MdrCalculation } from "@/services/contracts/merchant";
import { BRAND_METRICS } from "@/config/brand";
import { getSupabase, toError } from "@/lib/supabase";
import type { MerchantTill, SettlementSummary } from "@/types/fintech";
import { currentMonthIso, endOfMonthIso, toSettlement, toTill } from "./mappers";

export class SupabaseMerchantService implements IMerchantService {
  private async monthRows(tillNumbers: string[]) {
    if (!tillNumbers.length) return [];
    const { data, error } = await getSupabase().from("settlement_summaries").select("*")
      .in("till_number", tillNumbers).eq("cycle_month", `${currentMonthIso()}-01`);
    if (error) throw toError(error);
    return data;
  }

  public async getTill(tillNumber: string): Promise<MerchantTill | null> {
    const { data, error } = await getSupabase().from("merchant_tills").select("*").eq("till_number", tillNumber).maybeSingle();
    if (error) throw toError(error);
    if (!data) return null;
    const [month] = await this.monthRows([tillNumber]);
    return toTill(data, month);
  }

  public async getAllTills(): Promise<MerchantTill[]> {
    const { data, error } = await getSupabase().from("merchant_tills").select("*").order("created_at");
    if (error) throw toError(error);
    const months = await this.monthRows(data.map((t) => t.till_number));
    return data.map((t) => toTill(t, months.find((m) => m.till_number === t.till_number)));
  }

  public calculateMdr(grossAmountTzs: number, mdrRatePercent: number = BRAND_METRICS.defaultMdrPercent): MdrCalculation {
    const mdrFeeTzs = Math.round(grossAmountTzs * (mdrRatePercent / 100));
    return { grossAmountTzs, mdrRatePercent, mdrFeeTzs, netAmountTzs: Math.max(0, grossAmountTzs - mdrFeeTzs) };
  }

  public async getSettlementSummary(tillNumber: string, month: string = currentMonthIso()): Promise<SettlementSummary> {
    const { data, error } = await getSupabase().from("settlement_summaries").select("*")
      .eq("till_number", tillNumber).eq("cycle_month", `${month}-01`).maybeSingle();
    if (error) throw toError(error);
    if (data) return toSettlement(data);
    // No collections yet in this month: an empty cycle for this Till.
    const till = await this.getTill(tillNumber);
    return {
      id: `${tillNumber}_${month}`,
      cycleMonth: month,
      tillNumber,
      businessName: till?.businessName ?? "",
      grossCollectionsTzs: 0,
      mdrPercent: till?.mdrRatePercent ?? BRAND_METRICS.defaultMdrPercent,
      totalMdrFeeTzs: 0,
      netSettlementTzs: 0,
      status: "PENDING",
      settlementDate: month === currentMonthIso() ? endOfMonthIso() : `${month}-01`,
      payoutAccount: till?.bankAccountMasked ?? "",
      transactionCount: 0,
    };
  }

  public async getSettlementHistory(tillNumber: string): Promise<SettlementSummary[]> {
    const { data, error } = await getSupabase().from("settlement_summaries").select("*")
      .eq("till_number", tillNumber).order("cycle_month", { ascending: false }).limit(24);
    if (error) throw toError(error);
    return data.map(toSettlement);
  }

  public async createCheckoutLink(tillNumber: string, amountTzs: number, reference: string): Promise<string> {
    const { data, error } = await getSupabase().rpc("merchant_create_checkout", {
      p_till_number: tillNumber,
      p_amount_tzs: amountTzs,
      p_reference: reference,
    });
    if (error) throw toError(error);
    return data as string;
  }
}

export const supabaseMerchantService = new SupabaseMerchantService();
