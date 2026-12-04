import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Navigate, Route, Routes } from "react-router-dom";

import AdminConsole from "@/pages/AdminConsole";
import AuditPage from "@/pages/AuditPage";
import CommandWall from "@/pages/CommandWall";
import Directory from "@/pages/Directory";
import IcConsole from "@/pages/IcConsole";
import Kiosk from "@/pages/Kiosk";
import Login from "@/pages/Login";
import Reports from "@/pages/Reports";
import ResponderView from "@/pages/ResponderView";
import Shifts from "@/pages/Shifts";
import TeamLeadConsole from "@/pages/TeamLeadConsole";
import { roleHome, useMe } from "@/lib/session";
import type { Role } from "@/lib/types";

function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-slate-400" />
        Establishing secure link
      </div>
    </div>
  );
}

function Protected({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { data: me, isLoading } = useMe();
  if (isLoading) return <FullPageLoader />;
  if (!me) return <Navigate to="/login" />;
  if (roles && !roles.includes(me.role)) return <Navigate to={roleHome(me.role)} />;
  return <>{children}</>;
}

function RootRedirect() {
  const { data: me, isLoading } = useMe();
  if (isLoading) return <FullPageLoader />;
  return <Navigate to={me ? roleHome(me.role) : "/login"} />;
}

const ALL_ROLES: Role[] = ["SYSTEM_ADMIN", "IC_OPERATOR", "TEAM_LEAD", "RESPONDER", "COMMAND_DISPLAY"];
const COMMAND_ROLES: Role[] = ["SYSTEM_ADMIN", "IC_OPERATOR", "COMMAND_DISPLAY"];

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<Login />} />
      <Route path="/display" element={<CommandWall />} />

      <Route
        path="/admin"
        element={
          <Protected roles={["SYSTEM_ADMIN"]}>
            <AdminConsole />
          </Protected>
        }
      />
      <Route
        path="/ic"
        element={
          <Protected roles={["IC_OPERATOR", "SYSTEM_ADMIN"]}>
            <IcConsole />
          </Protected>
        }
      />
      <Route
        path="/lead"
        element={
          <Protected roles={["TEAM_LEAD", "SYSTEM_ADMIN"]}>
            <TeamLeadConsole />
          </Protected>
        }
      />
      <Route
        path="/responder"
        element={
          <Protected roles={["RESPONDER", "SYSTEM_ADMIN"]}>
            <ResponderView />
          </Protected>
        }
      />
      <Route
        path="/directory"
        element={
          <Protected roles={ALL_ROLES}>
            <Directory />
          </Protected>
        }
      />
      <Route
        path="/audit"
        element={
          <Protected roles={["SYSTEM_ADMIN", "IC_OPERATOR"]}>
            <AuditPage />
          </Protected>
        }
      />
      <Route
        path="/reports"
        element={
          <Protected roles={["SYSTEM_ADMIN", "IC_OPERATOR"]}>
            <Reports />
          </Protected>
        }
      />
      <Route
        path="/shifts"
        element={
          <Protected roles={["SYSTEM_ADMIN", "IC_OPERATOR", "TEAM_LEAD"]}>
            <Shifts />
          </Protected>
        }
      />
      <Route
        path="/kiosk"
        element={
          <Protected roles={["SYSTEM_ADMIN", "IC_OPERATOR", "TEAM_LEAD", "RESPONDER"]}>
            <Kiosk />
          </Protected>
        }
      />
      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
}