import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { apiPatch, apiPost } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";

export type QueueKind = "PUNCH" | "STATUS";

export interface QueuedTask {
  id: string;
  kind: QueueKind;
  label: string;
  payload: Record<string, unknown>;
  created_at: string;
}

interface NetworkSimValue {
  online: boolean;
  simOffline: boolean;
  setSimOffline: (value: boolean) => void;
  queue: QueuedTask[];
  enqueue: (kind: QueueKind, label: string, payload: Record<string, unknown>) => void;
  flush: () => Promise<void>;
}

const STORAGE_KEY = "ert_offline_queue";
const NetworkSimContext = createContext<NetworkSimValue | null>(null);

function readQueue(): QueuedTask[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as QueuedTask[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: QueuedTask[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // Storage may be unavailable in private mode; the in-memory queue still works.
  }
}

export function NetworkSimProvider({ children }: { children: ReactNode }) {
  const [simOffline, setSimOfflineState] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const [queue, setQueue] = useState<QueuedTask[]>(readQueue);
  const flushing = useRef(false);

  const online = browserOnline && !simOffline;

  useEffect(() => {
    const goOnline = () => setBrowserOnline(true);
    const goOffline = () => setBrowserOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  const setSimOffline = useCallback((value: boolean) => {
    setSimOfflineState(value);
  }, []);

  const enqueue = useCallback((kind: QueueKind, label: string, payload: Record<string, unknown>) => {
    setQueue((previous) => {
      const next: QueuedTask[] = [
        ...previous,
        {
          id: crypto.randomUUID(),
          kind,
          label,
          payload,
          created_at: new Date().toISOString(),
        },
      ];
      writeQueue(next);
      return next;
    });
  }, []);

  const flush = useCallback(async () => {
    if (!online || flushing.current || queue.length === 0) return;
    flushing.current = true;
    try {
      const remaining: QueuedTask[] = [];
      let failed = false;
      for (const task of queue) {
        if (failed) {
          remaining.push(task);
          continue;
        }
        try {
          if (task.kind === "PUNCH") {
            await apiPost("/punch/scan", { ...task.payload, offline_queued: true });
          } else {
            await apiPatch(`/personnel/${String(task.payload.personnel_id)}`, {
              presence: task.payload.presence,
            });
          }
        } catch {
          remaining.push(task);
          failed = true;
        }
      }
      setQueue(remaining);
      writeQueue(remaining);
      await queryClient.invalidateQueries();
    } finally {
      flushing.current = false;
    }
  }, [online, queue]);

  useEffect(() => {
    if (online && queue.length > 0) void flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  return (
    <NetworkSimContext.Provider value={{ online, simOffline, setSimOffline, queue, enqueue, flush }}>
      {children}
    </NetworkSimContext.Provider>
  );
}

export function useNetworkSim(): NetworkSimValue {
  const context = useContext(NetworkSimContext);
  if (!context) throw new Error("useNetworkSim must be used inside NetworkSimProvider");
  return context;
}
