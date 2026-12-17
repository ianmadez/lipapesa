"use client";

/**
 * Authenticated portal shell (ADR-014): session guard, navy sidebar, top bar, demo role switcher.
 * Static export has no server middleware, so the guard runs on the client. Data access is still
 * protected server-side by Supabase RLS.
 */
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { authService } from "@/services";
import { useLanguage } from "@/i18n/LanguageContext";
import type { MerchantVertical, UserRole, UserSession } from "@/types/fintech";
import { Logo } from "@/components/ui/Brand";
import { IconArrow, IconClose, IconGlobe, IconGrid, IconLock, IconReceipt, IconStore, IconTicket } from "@/components/ui/icons";

interface PortalCtx {
  session: UserSession;
  refresh: () => Promise<void>;
}

const Ctx = createContext<PortalCtx | null>(null);

export const usePortal = (): PortalCtx => {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePortal must be used inside PortalShell");
  return c;
};

const NAV = [
  { href: "/portal", key: "overview", Icon: IconGrid, roles: ["CONSUMER", "WAKALA", "MERCHANT"] },
  { href: "/portal/pay", key: "pay", Icon: IconReceipt, roles: ["CONSUMER", "WAKALA", "MERCHANT"] },
  { href: "/portal/wakala", key: "wakala", Icon: IconTicket, roles: ["WAKALA"] },
  { href: "/portal/merchant", key: "merchant", Icon: IconStore, roles: ["MERCHANT"] },
  { href: "/portal/security", key: "security", Icon: IconLock, roles: ["CONSUMER", "WAKALA", "MERCHANT"] },
] as const;

const DEMO_OPTIONS: { role: UserRole; vertical?: MerchantVertical }[] = [
  { role: "CONSUMER" },
  { role: "WAKALA" },
  { role: "MERCHANT", vertical: "ECOMMERCE" },
  { role: "MERCHANT", vertical: "SCHOOL_EDUPAY" },
];

export const PortalShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const pathname = usePathname();
  const { dict, toggleLanguage } = useLanguage();
  const s = dict.app.shell;
  const [session, setSession] = useState<UserSession | null>(null);
  const [demo, setDemo] = useState(false);
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);

  const refresh = useCallback(async () => {
    setSession(await authService.refreshSession());
  }, []);

  useEffect(() => {
    let live = true;
    authService
      .getCurrentSession()
      .then((cur) => {
        if (!live) return;
        if (!cur) router.replace("/login");
        else setSession(cur);
      })
      .catch(() => router.replace("/login"));
    authService.isDemoRoleSwitchEnabled().then((on) => live && setDemo(on));
    const off = authService.onSessionChange((next) => {
      if (!next) router.replace("/login");
    });
    return () => {
      live = false;
      off();
    };
  }, [router]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- close the mobile drawer on navigation
  useEffect(() => setOpen(false), [pathname]);

  if (!session) {
    return (
      <div className="min-h-dvh grid place-items-center bg-bg-canvas">
        <p className="font-mono text-[12px] text-text-muted">{s.loading}</p>
      </div>
    );
  }

  const signOut = async () => {
    await authService.logout();
    router.replace("/login");
  };

  const switchRole = async (value: string) => {
    const opt = DEMO_OPTIONS[Number(value)];
    if (!opt) return;
    setSwitching(true);
    try {
      setSession(await authService.switchDemoRole(opt.role, opt.vertical));
    } finally {
      setSwitching(false);
    }
  };

  const currentDemo = DEMO_OPTIONS.findIndex(
    (o) => o.role === session.role && (!o.vertical || o.vertical === (session.merchantVertical ?? "ECOMMERCE")),
  );
  const code = session.tillNumber && session.role === "MERCHANT"
    ? `${s.tillLabel} ${session.tillNumber}`
    : session.agentCode && session.role === "WAKALA"
      ? `${s.agentLabel} ${session.agentCode}`
      : session.phone;

  const sidebar = (
    <nav className="flex flex-col h-full">
      <div className="h-16 flex items-center justify-between px-5">
        <Link href="/" aria-label="LipaPesa home"><Logo className="h-7 w-auto brightness-0 invert" /></Link>
        <button type="button" className="lg:hidden text-white/70 hover:text-white cursor-pointer" onClick={() => setOpen(false)} aria-label={dict.common.close}>
          <IconClose size={20} />
        </button>
      </div>
      <div className="mx-4 mt-2 rounded-xl border border-white/10 bg-white/5 p-4">
        <p className="text-white font-medium truncate">{session.businessName || session.fullName}</p>
        <p className="mt-0.5 text-[12px] text-white/60">
          {s.roles[session.role]}
          {session.role === "MERCHANT" && session.merchantVertical ? ` · ${s.verticals[session.merchantVertical]}` : ""}
        </p>
        <p className="mt-2 font-mono text-[12px] text-brand-cyan truncate">{code}</p>
      </div>
      <ul className="mt-5 px-3 space-y-0.5 flex-1">
        {NAV.filter((n) => (n.roles as readonly string[]).includes(session.role)).map(({ href, key, Icon }) => {
          const active = href === "/portal" ? pathname === "/portal" || pathname === "/portal/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                className={`h-10 px-3 rounded-lg flex items-center gap-3 text-[14px] transition-colors ${
                  active ? "bg-brand-primary text-white" : "text-white/70 hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon size={18} /> {s.nav[key]}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="p-3 border-t border-white/10 space-y-0.5">
        <button type="button" onClick={toggleLanguage} className="w-full h-10 px-3 rounded-lg flex items-center gap-3 text-[14px] text-white/70 hover:text-white hover:bg-white/5 cursor-pointer">
          <IconGlobe size={18} /> {dict.common.badiliLugha}
        </button>
        <button type="button" onClick={signOut} className="w-full h-10 px-3 rounded-lg flex items-center gap-3 text-[14px] text-white/70 hover:text-white hover:bg-white/5 cursor-pointer">
          <IconArrow size={18} className="rotate-180" /> {s.signOut}
        </button>
      </div>
    </nav>
  );

  return (
    <Ctx.Provider value={{ session, refresh }}>
      <div className="min-h-dvh bg-bg-canvas lg:grid lg:grid-cols-[260px_1fr]">
        <aside className="hidden lg:block sticky top-0 h-dvh bg-brand-navy">{sidebar}</aside>
        {open && (
          <div className="lg:hidden fixed inset-0 z-50">
            <button type="button" aria-label={dict.common.close} className="absolute inset-0 bg-brand-navy/50 backdrop-blur-sm" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 w-[82%] max-w-[300px] bg-brand-navy">{sidebar}</aside>
          </div>
        )}
        <div className="min-w-0 flex flex-col">
          <header className="sticky top-0 z-30 h-14 sm:h-16 bg-white/85 backdrop-blur border-b border-border-subtle flex items-center gap-3 px-4 sm:px-6 lg:px-8">
            <button type="button" className="lg:hidden h-9 w-9 grid place-items-center rounded-lg border border-border-subtle cursor-pointer" onClick={() => setOpen(true)} aria-label={s.menu}>
              <IconGrid size={18} />
            </button>
            <p className="hidden sm:block text-[12px] font-mono text-text-muted truncate">{s.sandbox}</p>
            {demo && (
              <label className="ml-auto flex items-center gap-2 text-[12px] text-text-muted" title={s.demoSwitchHint}>
                <span className="hidden md:inline">{s.demoSwitch}</span>
                <select
                  value={currentDemo}
                  disabled={switching}
                  onChange={(e) => switchRole(e.target.value)}
                  className="h-9 pl-2.5 pr-7 rounded-lg border border-border-subtle bg-white text-[13px] text-brand-navy cursor-pointer disabled:opacity-60"
                >
                  {DEMO_OPTIONS.map((o, i) => (
                    <option key={i} value={i}>
                      {s.roles[o.role]}{o.vertical ? ` · ${s.verticals[o.vertical]}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </header>
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">{children}</main>
          <p className="sm:hidden px-4 pb-4 text-center text-[11px] font-mono text-text-muted">{s.sandbox}</p>
        </div>
      </div>
    </Ctx.Provider>
  );
};

/** Shown when a module does not match the account role. */
export const RoleGate: React.FC<{ role: UserRole; children: React.ReactNode }> = ({ role, children }) => {
  const { session } = usePortal();
  const s = useLanguage().dict.app.shell;
  if (session.role === role) return <>{children}</>;
  return (
    <div className="rounded-xl border border-border-subtle bg-white p-8 text-center">
      <p className="text-[15px] text-brand-navy">{s.notForRole}</p>
      <Link href="/portal" className="mt-3 inline-block text-brand-primary text-[14px] font-medium hover:underline">{s.nav.overview}</Link>
    </div>
  );
};
