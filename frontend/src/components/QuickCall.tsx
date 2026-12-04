import { useMutation } from "@tanstack/react-query";
import {
  Flame,
  HeartPulse,
  PhoneCall,
  ShieldAlert,
  Siren,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { apiErrorMessage, apiPost } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { speakAnnouncement } from "@/lib/voice";
import type { Incident, IncidentCreate, Priority, TargetMode } from "@/lib/types";

export interface CallPreset {
  label: string;
  type: string;
  priority: Priority;
  icon?: LucideIcon;
}

export const QUICK_CALL_PRESETS: CallPreset[] = [
  { label: "Medical", type: "Medical emergency", priority: "CRITICAL", icon: HeartPulse },
  { label: "Fire", type: "Fire", priority: "CRITICAL", icon: Flame },
  { label: "Gas leak", type: "Gas leak", priority: "CRITICAL", icon: Wind },
  { label: "Security", type: "Security incident", priority: "HIGH", icon: ShieldAlert },
];

const PRESET_ICONS: Record<string, LucideIcon> = {
  "Medical emergency": HeartPulse,
  Fire: Flame,
  "Gas leak": Wind,
  "Security incident": ShieldAlert,
};

function presetIcon(preset: CallPreset): LucideIcon {
  return preset.icon ?? PRESET_ICONS[preset.type] ?? Siren;
}

interface IncidentCallButtonsProps {
  presets?: CallPreset[];
  targetMode?: TargetMode;
  teamIds?: string[];
  personnelIds?: string[];
  location?: string;
  announce?: boolean;
  confirm?: boolean;
  sos?: boolean;
  featured?: boolean;
  className?: string;
}

export function IncidentCallButtons({
  presets = QUICK_CALL_PRESETS,
  targetMode = "ALL",
  teamIds = [],
  personnelIds = [],
  location = "Site-wide",
  announce = false,
  confirm = true,
  sos = false,
  featured = false,
  className,
}: IncidentCallButtonsProps) {
  const mutation = useMutation({
    mutationFn: (preset: CallPreset) => {
      const body: IncidentCreate = {
        type: preset.type,
        location,
        instructions: "",
        priority: preset.priority,
        announcement_text: "",
        target_mode: targetMode,
        team_ids: targetMode === "TEAMS" ? teamIds : [],
        personnel_ids: targetMode === "PEOPLE" ? personnelIds : [],
      };
      return apiPost<Incident>("/incidents", body);
    },
    onSuccess: (incident) => {
      toast.success(`Alarm ${incident.ref}: ${incident.type} alerted ${incident.alert_count} member(s)`);
      if (announce) speakAnnouncement(incident.announcement_text);
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      void queryClient.invalidateQueries({ queryKey: ["incidents"] });
      void queryClient.invalidateQueries({ queryKey: ["alerts"] });
      void queryClient.invalidateQueries({ queryKey: ["audit"] });
      void queryClient.invalidateQueries({ queryKey: ["personnel"] });
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });

  function call(preset: CallPreset) {
    if (confirm && !window.confirm(`Raise a ${preset.priority.toLowerCase()} alarm: ${preset.type} at ${location}?`)) {
      return;
    }
    mutation.mutate(preset);
  }

  if (sos) {
    const preset = presets[0];
    const Icon = presetIcon(preset);
    return (
      <button
        type="button"
        disabled={mutation.isPending}
        onClick={() => call(preset)}
        className={cn(
          "flex w-full items-center justify-center gap-2.5 rounded-lg bg-signal px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-red-600 active:scale-[0.99] disabled:opacity-60",
          className,
        )}
      >
        <Icon className="size-4" aria-hidden />
        {mutation.isPending ? "Sounding alarm…" : preset.label}
      </button>
    );
  }

  if (featured) {
    return (
      <div className={cn("grid gap-2 sm:grid-cols-2 xl:grid-cols-4", className)}>
        {presets.map((preset) => {
          const Icon = presetIcon(preset);
          return (
            <button
              key={preset.label}
              type="button"
              disabled={mutation.isPending}
              onClick={() => call(preset)}
              title={`${preset.type} · ${preset.priority} priority`}
              className="group flex flex-col items-start gap-2 rounded-xl border border-red-200 bg-white px-4 py-3.5 text-left transition-colors hover:border-red-400 hover:bg-red-50 disabled:opacity-60"
            >
              <span className="flex size-9 items-center justify-center rounded-lg bg-red-50 text-red-600 transition-colors group-hover:bg-red-100">
                <Icon className="size-4.5" aria-hidden />
              </span>
              <span>
                <span className="block text-sm font-semibold text-foreground">{preset.label}</span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                  {preset.type} · {preset.priority.toLowerCase()}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span className="mr-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Siren className="size-3.5" aria-hidden /> Quick alarm
      </span>
      {presets.map((preset) => {
        const Icon = presetIcon(preset);
        return (
          <button
            key={preset.label}
            type="button"
            disabled={mutation.isPending}
            onClick={() => call(preset)}
            title={`${preset.type} · ${preset.priority} priority`}
            className="group flex items-center gap-2 rounded-lg border border-red-200 bg-white py-1.5 pl-1.5 pr-3 text-xs font-medium text-red-700 transition-colors hover:border-red-300 hover:bg-red-50 disabled:opacity-60"
          >
            <span className="flex size-6 items-center justify-center rounded-md bg-red-50 text-red-600 transition-colors group-hover:bg-red-100">
              <Icon className="size-3.5" aria-hidden />
            </span>
            {preset.label}
            <span className="rounded bg-red-50 px-1.5 py-px font-mono text-[9px] font-semibold uppercase tracking-wide text-red-600">
              {preset.priority}
            </span>
          </button>
        );
      })}
    </div>
  );
}
