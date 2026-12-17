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
export type AuthErrorCode = "PASSKEY_CANCELLED" | "PASSKEY_UNAVAILABLE" | "INVALID_CREDENTIALS" | "PHONE_TAKEN" | "WEAK_PIN" | "NOT_CONFIGURED" | "UNKNOWN";

export class AuthError extends Error {
  constructor(public readonly code: AuthErrorCode, message?: string) {
    super(message ?? code);
    this.name = "AuthError";
  }
}

/** A device passkey (fingerprint / face / screen lock) registered to the account. ADR-015. */
export interface PasskeyInfo {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface IAuthService {
  login(credentials: LoginCredentials): Promise<UserSession>;
  /** True when this browser can use passkeys. */
  passkeysSupported(): boolean;
  /** Sign in with a passkey already registered on this device. */
  loginWithPasskey(): Promise<UserSession>;
  /** Register this device's passkey for the signed-in user. */
  registerPasskey(): Promise<void>;
  listPasskeys(): Promise<PasskeyInfo[]>;
  removePasskey(id: string): Promise<void>;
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
