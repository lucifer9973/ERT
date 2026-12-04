import { useEffect, useState, type ReactNode } from "react";
import { format } from "date-fns";
import {
  CalendarDays,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  MonitorPlay,
  Radio,
  ScanLine,
  ShieldCheck,
  Siren,
  Users,
  WifiOff,
} from "lucide-react";
import { Link, NavLink, useNavigate } from "react-router-dom";

import { AlarmBanner } from "@/components/AlarmBanner";
import { PrototypeBanner } from "@/components/ops";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useNetworkSim } from "@/lib/offline";
import { endSession, roleHome, useMe } from "@/lib/session";
import type { Role } from "@/lib/types";

const ROLE_LABELS: Record<Role, string> = {
  SYSTEM_ADMIN: "System administrator",
  IC_OPERATOR: "Incident commander",
  TEAM_LEAD: "Team lead",
  RESPONDER: "ERT responder",
  COMMAND_DISPLAY: "Command display",
};

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: Role[];
}

const NAV_ITEMS: NavItem[] = [
  { to: "/display", label: "Command wall", icon: MonitorPlay },
  { to: "/ic", label: "IC console", icon: Siren, roles: ["IC_OPERATOR", "SYSTEM_ADMIN"] },
  { to: "/lead", label: "Team lead", icon: ShieldCheck, roles: ["TEAM_LEAD", "SYSTEM_ADMIN"] },
  { to: "/responder", label: "My status", icon: Radio, roles: ["RESPONDER", "SYSTEM_ADMIN"] },
  { to: "/admin", label: "Admin", icon: LayoutDashboard, roles: ["SYSTEM_ADMIN"] },
  { to: "/directory", label: "Directory", icon: Users },
  { to: "/shifts", label: "Shifts", icon: CalendarDays, roles: ["SYSTEM_ADMIN", "IC_OPERATOR", "TEAM_LEAD"] },
  { to: "/kiosk", label: "Check-in", icon: ScanLine },
  { to: "/audit", label: "Audit", icon: ClipboardList, roles: ["SYSTEM_ADMIN", "IC_OPERATOR"] },
  { to: "/reports", label: "Reports", icon: FileText, roles: ["SYSTEM_ADMIN", "IC_OPERATOR"] },
];

function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="hidden text-right md:block">
      <div className="font-mono text-[13px] font-medium leading-none tabular-nums text-foreground">
        {format(now, "HH:mm:ss")}
      </div>
      <div className="mt-1 text-[11px] text-muted-foreground">{format(now, "dd MMM yyyy")} · IST</div>
    </div>
  );
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const { data: me } = useMe();
  const { online, simOffline, setSimOffline } = useNetworkSim();
  const navigate = useNavigate();

  const navItems = NAV_ITEMS.filter((item) => {
    if (item.to === "/lead" && me?.role === "TEAM_LEAD") return true;
    if (!item.roles) return true;
    return me ? item.roles.includes(me.role) : false;
  });

  async function onLogout() {
    await endSession();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PrototypeBanner />
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div
          className={cn(
            "mx-auto flex w-full items-center gap-4 px-4 py-3 md:px-6",
            wide ? "max-w-[1560px]" : "max-w-6xl",
          )}
        >
          <Link to={me ? roleHome(me.role) : "/login"} className="flex shrink-0 items-center gap-2.5" aria-label="ERT Home">
            <Siren className="size-5 text-signal" aria-hidden />
            <span>
              <span className="block text-[15px] font-medium leading-none text-foreground">ERT</span>
              <span className="mt-1 block text-[11px] leading-none text-muted-foreground">Emergency Response Team</span>
            </span>
          </Link>

          <nav className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      "flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                      isActive && "bg-primary text-primary-foreground",
                    )
                  }
                >
                  <Icon className="size-4" aria-hidden />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSimOffline(!simOffline)}
              title={simOffline ? "Simulated offline. Click to restore" : "Simulate offline"}
              className={cn(
                "flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
                online
                  ? "border-border text-muted-foreground hover:bg-muted"
                  : "border-red-200 bg-red-50 text-red-600",
              )}
            >
              {online ? (
                <span className="size-1.5 rounded-full bg-positive" />
              ) : (
                <WifiOff className="size-3.5" aria-hidden />
              )}
              {online ? "Online" : "Offline"}
            </button>
            <LiveClock />
            {me && (
              <div className="flex items-center gap-2 border-l border-border pl-3">
                <div className="hidden text-right md:block">
                  <div className="text-xs font-medium leading-tight text-foreground">{me.name}</div>
                  <div className="text-[11px] leading-tight text-muted-foreground">{ROLE_LABELS[me.role]}</div>
                </div>
                <Button variant="ghost" size="icon-sm" onClick={onLogout} title="Sign out" aria-label="Sign out">
                  <LogOut className="size-4" />
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>

      <AlarmBanner />

      <main
        className={cn(
          "mx-auto w-full flex-1 px-4 py-6 md:px-6",
          wide ? "max-w-[1560px]" : "max-w-6xl",
        )}
      >
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-3xl font-medium tracking-tight text-foreground">{title}</h1>
            {subtitle && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted-foreground">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {children}
      </main>

      <footer className="border-t border-border px-4 py-4 md:px-6">
        <div className="mx-auto flex max-w-[1560px] flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>ERT · Incident command prototype</span>
          <span>Not for real emergencies · Call 112</span>
        </div>
      </footer>
    </div>
  );
}