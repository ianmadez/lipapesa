/**
 * Supabase Payment Adapter. Rail calls go through `rail_collect` / `rail_disburse` RPCs.
 * In `rail_mode = sandbox` the server confirms at once; in `live` a rail webhook settles (Phase 4).
 */
import { DisbursementRequest, IPaymentService, StkPushRequest, TransactionFilter } from "@/services/contracts/payments";
import { getSupabase, toError } from "@/lib/supabase";
import type { Transaction } from "@/types/fintech";
import { toTransaction } from "./mappers";

export class SupabasePaymentService implements IPaymentService {
  public async sendStkPush(req: StkPushRequest): Promise<Transaction> {
    const { data, error } = await getSupabase().rpc("rail_collect", {
      p_rail: req.rail,
      p_amount_tzs: req.amountTzs,
      p_customer_phone: req.customerPhone,
      p_category: req.category ?? null,
      p_till_number: req.tillNumber ?? null,
      p_description: req.description ?? null,
    });
    if (error) throw toError(error);
    return toTransaction(data);
  }

  public async disburse(req: DisbursementRequest): Promise<Transaction> {
    const { data, error } = await getSupabase().rpc("rail_disburse", {
      p_rail: req.rail,
      p_amount_tzs: req.amountTzs,
      p_recipient_phone: req.recipientPhone,
      p_description: req.description ?? null,
    });
    if (error) throw toError(error);
    return toTransaction(data);
  }

  public async getTransactions(filter: TransactionFilter = {}): Promise<Transaction[]> {
    let q = getSupabase().from("transactions").select("*").order("created_at", { ascending: false });
    if (filter.tillNumber) q = q.eq("till_number", filter.tillNumber);
    if (filter.agentCode) q = q.eq("agent_code", filter.agentCode);
    if (filter.rail) q = q.eq("rail", filter.rail);
    if (filter.status) q = q.eq("status", filter.status);
    const { data, error } = await q.limit(filter.limit ?? 100);
    if (error) throw toError(error);
    return data.map(toTransaction);
  }

  public async getTransactionById(id: string): Promise<Transaction | null> {
    const col = /^[0-9a-f-]{36}$/i.test(id) ? "id" : "reference";
    const { data, error } = await getSupabase().from("transactions").select("*").eq(col, id).maybeSingle();
    if (error) throw toError(error);
    return data ? toTransaction(data) : null;
  }
}

export const supabasePaymentService = new SupabasePaymentService();
