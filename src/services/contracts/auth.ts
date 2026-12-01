/**
 * Authentication Service Contract
 * Spec: docs/00-DOCUMENTATION-STANDARD.md & docs/03-SYSTEM-ARCHITECTURE.md
 */

import { MerchantVertical, UserRole, UserSession } from "@/types/fintech";

export interface LoginCredentials {
  phone: string;
  pin: string;
}

export interface SignupData {
  role: UserRole;
  fullName: string;
  phone: string;
  pin: string;
  businessName?: string;
  vertical?: MerchantVertical;
  agentLocation?: string;
  tinNumber?: string;
  nidaNumber?: string;
}

/** Error codes the UI translates. Adapters throw AuthError with one of these. */
export type AuthErrorCode = "INVALID_CREDENTIALS" | "PHONE_TAKEN" | "WEAK_PIN" | "NOT_CONFIGURED" | "UNKNOWN";

export class AuthError extends Error {
  constructor(public readonly code: AuthErrorCode, message?: string) {
    super(message ?? code);
    this.name = "AuthError";
  }
}

export interface IAuthService {
  login(credentials: LoginCredentials): Promise<UserSession>;
  signup(data: SignupData): Promise<UserSession>;
  getCurrentSession(): Promise<UserSession | null>;
  logout(): Promise<void>;
  /** Re-reads the profile (after a role switch or balance change). */
  refreshSession(): Promise<UserSession | null>;
  /** Fires on sign-in, sign-out and token refresh. Returns an unsubscribe function. */
  onSessionChange(callback: (session: UserSession | null) => void): () => void;
  /** Stakeholder walkthrough switch. Server decides if it is enabled. */
  isDemoRoleSwitchEnabled(): Promise<boolean>;
  switchDemoRole(role: UserRole, vertical?: MerchantVertical): Promise<UserSession>;
}
