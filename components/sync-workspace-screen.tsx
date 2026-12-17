"use client";

import { useState } from "react";
import SyncManagementScreen, { type SyncModeName, type SyncSide } from "@/components/sync-management-screen";
import DevicePairingScreen from "@/components/device-pairing-screen";
import type { AuthSession } from "@/lib/local-db";

type Props = {
  session: AuthSession;
  onSessionUpdate: (session: AuthSession) => void;
  side: SyncSide;
  linked: boolean;
  online: boolean;
  pendingCount: number;
  message: string;
  busy: boolean;
  loading: boolean;
  mode: SyncModeName;
  isOwner: boolean;
  intervalSeconds: 10 | 60;
  onManualSync: () => Promise<void>;
  onSetMode: (mode: SyncModeName, intervalSeconds: 10 | 60) => Promise<void>;
};

const tabButton = (active: boolean) => ({
  minHeight: 42,
  padding: "9px 16px",
  border: active ? "1px solid #5b36a2" : "1px solid #e4deef",
  borderRadius: 9,
  background: active ? "#5b36a2" : "#fff",
  color: active ? "#fff" : "#5b5364",
  fontWeight: 700 as const,
  cursor: "pointer"
});

export default function SyncWorkspaceScreen(props: Props) {
  const [tab, setTab] = useState<"status" | "devices">("status");

  return (
    <section dir="rtl" style={{ display: "grid", gap: 16, color: "#271d36" }}>
      <header style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        gap: 14, flexWrap: "wrap", padding: "16px 18px",
        background: "linear-gradient(110deg,#f7f3fc,#fff)",
        border: "1px solid #e8e1f1", borderRadius: 14
      }}>
        <div>
          <span style={{ color: "#7658a7", fontSize: 11, fontWeight: 800 }}>إدارة الاتصال ونقل البيانات</span>
          <h2 style={{ margin: "3px 0 4px", fontSize: 22 }}>المزامنة</h2>
          <p style={{ margin: 0, color: "#776c86", lineHeight: 1.7, fontSize: 13 }}>
            تحكم في طريقة تحديث البيانات، وحالة الاتصال، والأجهزة المرتبطة من مكان واحد.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="tablist" aria-label="أقسام المزامنة">
          <button type="button" role="tab" aria-selected={tab === "status"} style={tabButton(tab === "status")} onClick={() => setTab("status")}>حالة المزامنة</button>
          <button type="button" role="tab" aria-selected={tab === "devices"} style={tabButton(tab === "devices")} onClick={() => setTab("devices")}>ربط الأجهزة</button>
        </div>
      </header>

      {tab === "status" ? (
        <SyncManagementScreen
          side={props.side}
          linked={props.linked}
          online={props.online}
          pendingCount={props.pendingCount}
          message={props.message}
          busy={props.busy}
          loading={props.loading}
          mode={props.mode}
          isOwner={props.isOwner}
          intervalSeconds={props.intervalSeconds}
          onManualSync={props.onManualSync}
          onSetMode={props.onSetMode}
        />
      ) : (
        <DevicePairingScreen session={props.session} onSessionUpdate={props.onSessionUpdate} />
      )}
    </section>
  );
}
