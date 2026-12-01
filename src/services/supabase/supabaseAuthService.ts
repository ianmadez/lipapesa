/**
 * Supabase Authentication Adapter. Implements IAuthService (ADR-005, ADR-014).
 * Profile + Till / Agent code are created by the `handle_new_user` database trigger.
 */
import { AuthError, IAuthService, LoginCredentials, SignupData } from "@/services/contracts/auth";
import { AUTH_CONFIG, phoneToLoginId } from "@/config/auth";
import { getSupabase, toError } from "@/lib/supabase";
import type { MerchantVertical, UserRole, UserSession } from "@/types/fintech";
import { toSession } from "./mappers";

const PIN_RE = new RegExp(`^\\d{${AUTH_CONFIG.pinLength}}$`);

export class SupabaseAuthService implements IAuthService {
  private async loadSession(userId: string): Promise<UserSession | null> {
    const sb = getSupabase();
    const [profile, till, agent] = await Promise.all([
      sb.from("profiles").select("*").eq("id", userId).maybeSingle(),
      sb.from("merchant_tills").select("till_number").eq("owner_id", userId).order("created_at").limit(1).maybeSingle(),
      sb.from("wakala_agents").select("agent_code, float_balance_tzs").eq("owner_id", userId).maybeSingle(),
    ]);
    if (profile.error) throw toError(profile.error);
    if (!profile.data) return null;
    return toSession(profile.data, {
      tillNumber: till.data?.till_number,
      agentCode: agent.data?.agent_code,
      floatTzs: agent.data ? Number(agent.data.float_balance_tzs) : undefined,
    });
  }

  private assertPin(pin: string) {
    if (!PIN_RE.test(pin)) throw new AuthError("WEAK_PIN");
  }

  public async login({ phone, pin }: LoginCredentials): Promise<UserSession> {
    this.assertPin(pin);
    const { data, error } = await getSupabase().auth.signInWithPassword({ email: phoneToLoginId(phone), password: pin });
    if (error || !data.user) throw new AuthError(error?.code === "invalid_credentials" ? "INVALID_CREDENTIALS" : "UNKNOWN", error?.message);
    const session = await this.loadSession(data.user.id);
    if (!session) throw new AuthError("UNKNOWN", "Profile missing");
    return session;
  }

  public async signup(d: SignupData): Promise<UserSession> {
    this.assertPin(d.pin);
    if (!AUTH_CONFIG.phonePattern.test(d.phone)) throw new AuthError("UNKNOWN", "Invalid phone");
    const { data, error } = await getSupabase().auth.signUp({
      email: phoneToLoginId(d.phone),
      password: d.pin,
      options: {
        data: {
          full_name: d.fullName.trim(),
          phone: d.phone,
          role: d.role,
          merchant_vertical: d.role === "MERCHANT" ? d.vertical ?? "ECOMMERCE" : null,
          business_name: d.businessName?.trim() || null,
          tin_number: d.tinNumber?.trim() || null,
          nida_number: d.nidaNumber?.trim() || null,
          agent_location: d.agentLocation?.trim() || null,
        },
      },
    });
    if (error) {
      if (error.code === "user_already_exists" || /already registered/i.test(error.message)) throw new AuthError("PHONE_TAKEN");
      if (error.code === "weak_password") throw new AuthError("WEAK_PIN");
      throw new AuthError("UNKNOWN", error.message);
    }
    // Supabase returns a user with no identities (and no session) for an existing login ID.
    if (data.user && !data.session && data.user.identities?.length === 0) throw new AuthError("PHONE_TAKEN");
    // Email confirmation must be off in Supabase Auth settings, so signUp returns a session.
    if (!data.user || !data.session) throw new AuthError("NOT_CONFIGURED", "Sign-up returned no session");
    const session = await this.loadSession(data.user.id);
    if (!session) throw new AuthError("UNKNOWN", "Profile missing");
    return session;
  }

  public async getCurrentSession(): Promise<UserSession | null> {
    const { data } = await getSupabase().auth.getSession();
    return data.session ? this.loadSession(data.session.user.id) : null;
  }

  public refreshSession(): Promise<UserSession | null> {
    return this.getCurrentSession();
  }

  public onSessionChange(callback: (session: UserSession | null) => void): () => void {
    const { data } = getSupabase().auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_OUT" || !s) {
        callback(null);
        return;
      }
      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        // Defer: Supabase forbids awaiting other client calls inside this callback.
        setTimeout(() => {
          this.loadSession(s.user.id).then(callback).catch(() => callback(null));
        }, 0);
      }
    });
    return () => data.subscription.unsubscribe();
  }

  public async logout(): Promise<void> {
    await getSupabase().auth.signOut();
  }

  public async isDemoRoleSwitchEnabled(): Promise<boolean> {
    const { data, error } = await getSupabase().rpc("demo_role_switch_enabled");
    return !error && data === true;
  }

  public async switchDemoRole(role: UserRole, vertical?: MerchantVertical): Promise<UserSession> {
    const { data, error } = await getSupabase().rpc("demo_switch_role", { p_role: role, p_vertical: vertical ?? null });
    if (error) throw toError(error);
    const session = await this.loadSession(data.id);
    if (!session) throw new Error("Profile missing");
    return session;
  }
}

export const supabaseAuthService = new SupabaseAuthService();
