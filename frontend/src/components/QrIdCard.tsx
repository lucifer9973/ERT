import { QRCodeSVG } from "qrcode.react";

import { PRESENCE_META } from "@/components/ops";
import { cn } from "@/lib/utils";
import type { Personnel } from "@/lib/types";

export function QrIdCard({
  personnel,
  teamName,
  className,
}: {
  personnel: Personnel;
  teamName?: string | null;
  className?: string;
}) {
  const presence = PRESENCE_META[personnel.presence];

  return (
    <div
      data-testid={`qr-card-${personnel.employee_code.toLowerCase()}`}
      className={cn(
        "relative w-72 overflow-hidden rounded-md border border-black/10 bg-paper text-paper-ink shadow-[0_18px_45px_rgba(0,0,0,0.35)]",
        className,
      )}
    >
      <div className="flex items-center justify-between border-b border-paper-ink/15 px-4 py-2.5">
        <span className="text-[11px] font-medium text-paper-ink">ERT</span>
        <span className="text-[11px] text-paper-muted">Emergency pass</span>
      </div>

      <div className="flex gap-4 p-4">
        <div className="shrink-0 rounded-sm bg-white p-1.5">
          <QRCodeSVG
            value={personnel.employee_code}
            size={92}
            level="M"
            bgColor="#ffffff"
            fgColor="#23201a"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-heading text-lg font-medium leading-tight">{personnel.name}</div>
          <div className="mt-0.5 font-mono text-[11px] text-paper-muted">{personnel.employee_code}</div>
          <div className="mt-1.5 truncate text-xs">{personnel.role_title}</div>
          <div className="truncate text-[11px] text-paper-muted">{teamName ?? "Unassigned"}</div>
          <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-paper-muted">
            <span className={cn("size-1.5 rounded-full", presence.dotClass)} aria-hidden />
            {presence.label}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-paper-ink/15 px-4 py-2 text-[10px] text-paper-muted">
        <span>Scan at any ERT kiosk</span>
        <span className="font-mono">Simulated</span>
      </div>
    </div>
  );
}
