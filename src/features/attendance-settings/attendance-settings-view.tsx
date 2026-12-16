import { useState } from "react";
import { CalendarClock, Clock3, List, MessagesSquare } from "lucide-react";
import { AttendanceNotice } from "../../../shared/attendance-automation-contract.js";
import { Button } from "../../components/button";
import { AttendanceMenuSettings } from "./attendance-menu-settings";
import { HoursSettings } from "./hours-settings";
import { InactivitySettings } from "./inactivity-settings";
import { NoticeSettings } from "./notice-settings";
import { useAttendanceMenuSettings } from "./use-attendance-menu-settings";
import { useAttendanceSettings } from "./use-attendance-settings";
import type { NoticeKey } from "./attendance-settings-types";

const tabs = [
  { id: "menu", label: "Menu", Icon: List },
  { id: "hours", label: "Horários", Icon: CalendarClock },
  { id: "messages", label: "Mensagens automáticas", Icon: MessagesSquare },
  { id: "inactivity", label: "Inatividade", Icon: Clock3 },
] as const;

export function AttendanceSettingsView({ municipalityId }: { municipalityId: string }) {
  const [tab, setTab] = useState<typeof tabs[number]["id"]>("menu");
  const [editing, setEditing] = useState<NoticeKey | null>(null);
  const { settings, busy, status, error, load, clear, save, saveMenu } = useAttendanceSettings(municipalityId);
  const menu = useAttendanceMenuSettings(settings ?? { menu: [], sectors: [] }, busy, saveMenu);
  const props = { settings, busy, save };

  return (
    <>
      <nav aria-label="Configurações da Central de Atendimento" className="tw:flex tw:flex-wrap tw:gap-2">
        {tabs.map(({ id, label, Icon }) => (
          <Button key={id} variant="menu" aria-current={id === tab} disabled={busy || !!menu.draft || !!editing}
            onClick={() => { clear(); setTab(id); }}>
            <Icon size={16} aria-hidden />{label}
          </Button>
        ))}
      </nav>
      {error && <div role="alert" className="form-error">{error}
        {!settings && <Button variant="outline" onClick={() => void load()}>Tentar de novo</Button>}
      </div>}
      {status && <div role="status" className="form-hint">{status}</div>}
      {!settings && !error && <p role="status">Carregando configurações…</p>}
      {settings && tab === "menu" && <AttendanceMenuSettings settings={menu} editWelcome={() => {
        clear(); setEditing(AttendanceNotice.WELCOME); setTab("messages");
      }} />}
      {settings && tab === "hours" && <HoursSettings {...props} />}
      {settings && tab === "messages" && <NoticeSettings {...props} editing={editing} onEdit={(key) => { if (key) clear(); setEditing(key); }} />}
      {settings && tab === "inactivity" && <InactivitySettings {...props} />}
    </>
  );
}
