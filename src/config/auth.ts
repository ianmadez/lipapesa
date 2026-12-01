/**
 * Auth identity rules (ADR-014).
 * Users sign in with phone + 6-digit PIN. There is no SMS provider yet, so the phone maps to a
 * stable internal login ID. When SMS OTP is added, only SupabaseAuthService changes.
 */
export const AUTH_CONFIG = {
  pinLength: 6,
  phoneLoginDomain: "phone.lipapesa.co.tz",
  /** Tanzanian mobile numbers: +255 then 9 digits. */
  phonePattern: /^\+255[0-9]{9}$/,
} as const;

/** "0754 112 233" / "754112233" / "+255754112233" -> "+255754112233" */
export const toE164 = (input: string): string => {
  const digits = input.replace(/\D/g, "").replace(/^255/, "").replace(/^0/, "");
  return `+255${digits}`;
};

export const phoneToLoginId = (e164: string): string => `${e164.replace(/\D/g, "")}@${AUTH_CONFIG.phoneLoginDomain}`;
