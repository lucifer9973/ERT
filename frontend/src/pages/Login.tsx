import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, KeyRound, Loader2, ShieldAlert, Siren, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { MarkRail } from "@/components/ops";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiErrorMessage, apiGet } from "@/lib/api";
import { roleHome, useLogin, useMe } from "@/lib/session";
import type { Persona, Role } from "@/lib/types";

const ROLE_LABEL: Record<Role, string> = {
  SYSTEM_ADMIN: "Admin",
  IC_OPERATOR: "Incident commander",
  TEAM_LEAD: "Team lead",
  RESPONDER: "Responder",
  COMMAND_DISPLAY: "Command display",
};

const FALLBACK_PERSONAS: Persona[] = [
  { username: "ic.demo", name: "Sarah Chen", role: "IC_OPERATOR", role_title: "Incident Commander", pin: "1234" },
  { username: "lead.demo", name: "Marcus Kim", role: "TEAM_LEAD", role_title: "Team Lead", pin: "1234" },
  { username: "responder1.demo", name: "Alex Rivera", role: "RESPONDER", role_title: "ERT Responder", pin: "1234" },
  { username: "responder2.demo", name: "Jordan Lee", role: "RESPONDER", role_title: "ERT Responder", pin: "1234" },
  { username: "admin.demo", name: "System Admin", role: "SYSTEM_ADMIN", role_title: "System Administrator", pin: "1234" },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <Siren className="size-5 text-signal" aria-hidden />
      <div>
        <div className="text-[15px] font-medium leading-none text-foreground">ERT</div>
        <div className="mt-1 text-[11px] leading-none text-muted-foreground">Emergency Response Team</div>
      </div>
    </div>
  );
}

function IncidentPreview() {
  return (
    <div className="w-full max-w-[430px] rounded-md border border-border bg-paper p-5 text-paper-ink shadow-[0_12px_32px_rgba(0,0,0,0.08)]">
      <div className="flex items-center justify-between gap-3 border-b border-paper-ink/15 pb-3">
        <div className="flex items-center gap-2">
          <span className="size-1.5 rounded-full bg-red-600" aria-hidden />
          <span className="font-mono text-[10px] font-medium text-red-700">Live incident · INC-001</span>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-paper-muted">16:42:08</span>
      </div>

      <div className="pt-4">
        <div className="font-heading text-xl font-medium leading-snug">Fire in Tower B — Level 3</div>
        <div className="mt-1 text-xs text-paper-muted">Tower B, Level 3 · 3 teams dispatched</div>
      </div>

      <div className="mt-5 flex items-center justify-between gap-4 border-t border-paper-ink/15 pt-4">
        <div>
          <div className="text-[11px] text-paper-muted">Acknowledgement</div>
          <div className="mt-1 font-mono text-sm font-medium tabular-nums">12 of 19</div>
        </div>
        <MarkRail
          total={19}
          filled={12}
          theme="paper"
          ariaLabel="12 of 19 responders acknowledged"
        />
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-paper-ink/15 pt-3 text-[10px] text-paper-muted">
        <span>Incident command · sample board</span>
        <span className="font-mono tabular-nums">00:03:42</span>
      </div>
    </div>
  );
}

export default function Login() {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const login = useLogin();
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);

  const personasQuery = useQuery({
    queryKey: ["personas"],
    queryFn: () => apiGet<Persona[]>("/auth/personas"),
    staleTime: 60_000,
    retry: 1,
    retryDelay: 1000,
  });

  const personas = (personasQuery.data && personasQuery.data.length > 0) ? personasQuery.data : FALLBACK_PERSONAS;

  useEffect(() => {
    if (me) navigate(roleHome(me.role), { replace: true });
  }, [me, navigate]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.target instanceof HTMLInputElement) return;
      const index = Number(event.key) - 1;
      if (Number.isInteger(index) && index >= 0 && index < personas.length) {
        event.preventDefault();
        signIn(personas[index]);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function signIn(persona: Persona) {
    setError(null);
    login.mutate(
      { username: persona.username, pin: persona.pin || "1234" },
      {
        onSuccess: (user) => {
          toast.success(`Signed in as ${user.name}`);
          navigate(roleHome(user.role), { replace: true });
        },
        onError: (err) => {
          const message = apiErrorMessage(err);
          setError(message);
          toast.error(message);
        },
      },
    );
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    login.mutate(
      { username, pin },
      {
        onSuccess: (user) => {
          toast.success(`Signed in as ${user.name}`);
          navigate(roleHome(user.role), { replace: true });
        },
        onError: (err) => {
          const message = apiErrorMessage(err);
          setError(message);
          toast.error(message);
        },
      },
    );
  }

  return (
    <div className="grid min-h-screen grid-cols-1 bg-background lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden border-r border-border lg:flex lg:flex-col lg:justify-between">
        <div className="px-10 pt-8">
          <div className="flex items-center justify-between gap-4">
            <Brand />
            <span className="text-[11px] text-muted-foreground">Simulation prototype</span>
          </div>
        </div>

        <div className="max-w-2xl px-10 py-12">
          <div className="mb-4 text-xs font-medium text-muted-foreground">Campus emergency response team</div>
          <h1 className="max-w-xl text-5xl font-medium leading-[1.08] tracking-[-0.03em] text-foreground xl:text-6xl text-balance">
            Every second is command presence.
          </h1>
          <p className="mt-5 max-w-lg text-sm leading-relaxed text-muted-foreground text-pretty">
            One operating picture for the emergency response team: live headcount, targeted dispatch,
            acknowledgement tracking, QR check-in and a complete audit trail.
          </p>

          <div className="mt-10">
            <IncidentPreview />
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <span>
              <span className="font-mono font-medium tabular-nums text-muted-foreground">8</span>{" "}
              <span className="text-muted-foreground">specialist teams</span>
            </span>
            <span>
              <span className="font-mono font-medium tabular-nums text-muted-foreground">50</span>{" "}
              <span className="text-muted-foreground">ERT personnel</span>
            </span>
            <span>
              <span className="font-mono font-medium tabular-nums text-muted-foreground">1</span>{" "}
              <span className="text-muted-foreground">live incident</span>
            </span>
          </div>
        </div>

        <div className="border-t border-border px-10 py-4 text-[11px] text-muted-foreground">
          Prototype only. Not connected to public emergency services — call 112 for real emergencies.
        </div>
      </section>

      <section className="flex flex-col px-5 py-8 sm:px-10">
        <div className="lg:hidden">
          <Brand />
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          <div className="mb-6">
            <div className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
              <KeyRound className="size-3.5" aria-hidden /> Secure access
            </div>
            <h2 className="text-3xl font-medium tracking-tight text-foreground">Sign in to the console</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Use a demo persona below or enter credentials. Demo PIN is{" "}
              <span className="font-mono text-muted-foreground">1234</span>.
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="username">Username</Label>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="username"
                  autoComplete="username"
                  className="pl-9"
                  placeholder="admin@ert.demo"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pin">PIN</Label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  className="pl-9 font-mono tracking-[0.3em]"
                  placeholder="••••"
                  maxLength={8}
                  value={pin}
                  onChange={(event) => setPin(event.target.value)}
                  required
                />
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <ShieldAlert className="size-4 shrink-0" aria-hidden /> {error}
              </div>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={login.isPending}>
              {login.isPending ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
              Enter command console
            </Button>
          </form>

          <div className="mt-8">
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="text-xs font-medium text-muted-foreground">Demo personas</div>
              <div className="text-[11px] text-muted-foreground">Press 1–5</div>
            </div>
            {personasQuery.isError && (
              <div className="mb-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10px] text-amber-700">
                Backend offline – using fallback personas
              </div>
            )}
            <div className="divide-y divide-border border-y border-border">
              {personasQuery.isLoading && !personasQuery.isError &&
                Array.from({ length: 5 }).map((_, index) => (
                  <div key={index} className="h-12 animate-pulse bg-muted/40" />
                ))}
              {personas.map((persona, index) => (
                <button
                  key={persona.username}
                  type="button"
                  onClick={() => signIn(persona)}
                  disabled={login.isPending}
                  className="group flex w-full items-center gap-3 px-1 py-2.5 text-left transition-colors hover:bg-muted/50 disabled:opacity-50"
                >
                  <span className="w-5 shrink-0 font-mono text-[10px] text-muted-foreground group-hover:text-foreground">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{persona.name}</span>
                    <span className="block truncate font-mono text-[10px] text-muted-foreground">{persona.username}</span>
                  </span>
                  <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:block">
                    {ROLE_LABEL[persona.role]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            Simulation data only. No personal data or emergency dispatch circuits are connected.
          </div>
        </div>
      </section>
    </div>
  );
}