/**
 * Service registry (ADR-005, ADR-014).
 * Auth, portal and ledger use the Supabase adapters. The public landing simulator keeps the
 * mock adapters (src/services/mock) because visitors are not signed in.
 * Phase 4: rail calls move to live providers server-side; these bindings stay the same.
 */
import type { IAuthService, IMerchantService, IPaymentService, IWakalaService } from "./contracts";
import { supabaseAuthService, supabaseMerchantService, supabasePaymentService, supabaseWakalaService } from "./supabase";

export const authService: IAuthService = supabaseAuthService;
export const paymentService: IPaymentService = supabasePaymentService;
export const wakalaService: IWakalaService = supabaseWakalaService;
export const merchantService: IMerchantService = supabaseMerchantService;
