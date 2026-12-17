/**
 * Consumer services catalogue (ADR-016). Mirrors the client's live app at lipapesa.vercel.app
 * (/bundles, /merchant, /send, /withdraw, /bills, /airtime), read 2026-12-17.
 * Values are copied as shown there. When real endpoints arrive, replace these constants with
 * API reads (bundle catalogue, merchant directory, agent locator, biller list, fee tariff).
 */
import type { PaymentRail } from "@/types/fintech";

/** Order and ids match the client app's navigation. */
export const CONSUMER_SERVICES = ["bundles", "merchant", "send", "withdraw", "bills", "airtime"] as const;
export type ConsumerServiceId = (typeof CONSUMER_SERVICES)[number];

export const BUNDLES = [
  { id: "daily", name: "Daily Bundle", size: "500 MB", priceTzs: 1_000, validityDays: 1 },
  { id: "weekly", name: "Weekly Bundle", size: "2 GB", priceTzs: 5_000, validityDays: 7 },
  { id: "monthly", name: "Monthly Bundle", size: "10 GB", priceTzs: 20_000, validityDays: 30 },
  { id: "premium", name: "Premium Bundle", size: "50 GB", priceTzs: 80_000, validityDays: 30 },
] as const;

/** Merchant directory as listed on the client app (demo data there too). */
export const MERCHANTS = [
  { id: "abc", name: "Supermarket ABC", category: "Retail", location: "Downtown", distanceKm: 0.3 },
  { id: "xyz", name: "Restaurant XYZ", category: "Food", location: "City Center", distanceKm: 0.8 },
  { id: "123", name: "Pharmacy 123", category: "Health", location: "Main Street", distanceKm: 1.2 },
  { id: "gas", name: "Gas Station", category: "Fuel", location: "Highway", distanceKm: 2.5 },
] as const;

export const AGENT_LOCATIONS = [
  { id: "downtown", name: "Downtown Branch", address: "123 Main Street, Dar es Salaam", distanceKm: 0.5 },
  { id: "city", name: "City Center", address: "456 Market Road, Dar es Salaam", distanceKm: 1.2 },
  { id: "airport", name: "Airport Branch", address: "789 Airport Way, Dar es Salaam", distanceKm: 3.5 },
] as const;

export const BILL_CATEGORIES = ["electricity", "water", "tv", "internet"] as const;
export type BillCategory = (typeof BILL_CATEGORIES)[number];

/** Airtime networks in the client app's order, mapped to our rail ids. */
export const AIRTIME_NETWORKS: { id: PaymentRail; name: string }[] = [
  { id: "MPESA", name: "Vodacom" },
  { id: "YAS", name: "YAS" },
  { id: "AIRTEL", name: "Airtel" },
  { id: "HALOPESA", name: "Halotel" },
];

export const AMOUNT_PRESETS: Record<"send" | "withdraw" | "airtime", number[]> = {
  send: [5_000, 10_000, 20_000, 50_000, 100_000],
  withdraw: [10_000, 20_000, 50_000, 100_000, 200_000],
  airtime: [1_000, 2_000, 5_000, 10_000, 20_000, 50_000],
};

/**
 * Service fee per service. The client app shows "Fee: TZS 0" with no tariff, so this is 0
 * until LIPATECH supplies the real fee schedule.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const serviceFeeTzs = (service: ConsumerServiceId, amountTzs: number): number => 0;
