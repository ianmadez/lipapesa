/**
 * Voucher catalogue. Must match the checks in `wakala_vend_vouchers`
 * (supabase/migrations/20261201000000_phase2_accounts_and_ledger.sql).
 */
export const VOUCHER_NETWORKS = ["Vodacom", "Yas", "Airtel", "Halotel"] as const;
export const VOUCHER_DENOMINATIONS_TZS = [500, 1000, 2000, 5000, 10000, 20000] as const;
export const VOUCHER_MAX_QUANTITY = 100;
export const FLOAT_MIN_TOP_UP_TZS = 1000;
