/**
 * Supabase Wakala Chap Chap Adapter. Float and voucher writes go through RPCs that lock the agent row.
 */
import { IWakalaService, TopUpFloatRequest, VendVouchersRequest } from "@/services/contracts/wakala";
import { getSupabase, toError } from "@/lib/supabase";
import type { VoucherBatch, WakalaFloat } from "@/types/fintech";
import { toFloat, toVoucher } from "./mappers";

export class SupabaseWakalaService implements IWakalaService {
  public async getFloatBalance(agentCode: string): Promise<WakalaFloat> {
    const { data, error } = await getSupabase().from("wakala_agents").select("*").eq("agent_code", agentCode).single();
    if (error) throw toError(error);
    return toFloat(data);
  }

  public async vendVouchers(req: VendVouchersRequest): Promise<VoucherBatch[]> {
    const { data, error } = await getSupabase().rpc("wakala_vend_vouchers", {
      p_network: req.network,
      p_denomination_tzs: req.denominationTzs,
      p_quantity: req.quantity,
      p_customer_phone: req.customerPhone ?? null,
    });
    if (error) throw toError(error);
    return (data ?? []).map(toVoucher);
  }

  public async topUpFloat(req: TopUpFloatRequest): Promise<WakalaFloat> {
    const { data, error } = await getSupabase().rpc("wakala_top_up_float", {
      p_rail: req.rail,
      p_amount_tzs: req.amountTzs,
      p_funding_phone: req.fundingPhone,
    });
    if (error) throw toError(error);
    return toFloat(data);
  }

  public async getInventory(agentCode: string): Promise<VoucherBatch[]> {
    const { data, error } = await getSupabase().from("vouchers").select("*").eq("agent_code", agentCode)
      .order("issued_at", { ascending: false }).limit(100);
    if (error) throw toError(error);
    return data.map(toVoucher);
  }
}

export const supabaseWakalaService = new SupabaseWakalaService();
