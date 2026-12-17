import type { Metadata } from "next";
import DevelopersPage from "@/components/marketing/pages/DevelopersPage";

export const metadata: Metadata = {
  title: "Developers",
  description: "LipaPesa API sandbox: STK Push, VISA checkout, voucher vending and MDR settlement, with signed webhooks.",
  alternates: { canonical: "./" },
};

export default function Page() {
  return <DevelopersPage />;
}
