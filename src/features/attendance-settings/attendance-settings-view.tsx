import { useEffect, useState } from "react";
import { AttendanceNotice } from "../../../shared/attendance-automation-contract.js";
import { SettingsScreen } from "../../../shared/config-permission-contract.js";
import { Button } from "../../components/button";
import { AttendanceMenuSettings } from "./attendance-menu-settings";
import { HoursSettings } from "./hours-settings";
import { InactivitySettings } from "./inactivity-settings";
import { NoticeSettings } from "./notice-settings";
import { useAttendanceMenuSettings } from "./use-attendance-menu-settings";
import { useAttendanceSettings } from "./use-attendance-settings";
import type { NoticeKey } from "./attendance-settings-types";

interface AttendanceSettingsProps {
  municipalityId: string;
  screen: string;
  onOpenMessages: () => void;
  onLockChange: (message: string) => void;
}

export function AttendanceSettingsView({ municipalityId, screen, onOpenMessages, onLockChange }: AttendanceSettingsProps) {
  const [editing, setEditing] = useState<NoticeKey | null>(null);
  const [dirty, setDirty] = useState(false);
  const { settings, busy, status, error, load, clear, save, saveMenu } = useAttendanceSettings(municipalityId);
  const menu = useAttendanceMenuSettings(settings ?? { menu: [], sectors: [] }, busy, saveMenu);
  const loaded = Boolean(settings);
  const props = { settings, busy, save };
  function onDirtyChange(changed: boolean) {
    if (changed) clear();
    setDirty(changed);
  }
  const lock = busy ? "Aguarde o término do salvamento."
    : menu.draft || editing || dirty ? "Salve ou cancele a edição antes de sair da tela." : "";

  useEffect(() => {
    onLockChange(lock);
    return () => onLockChange("");
  }, [lock, onLockChange]);

  useEffect(() => {
    // Keep the retry action available across screens if loading the municipality failed.
    if (loaded) clear();
  }, [screen, loaded, clear]);

  return (
    <>
      {error && <div role="alert" className="form-error">{error}
        {!settings && <Button variant="outline" onClick={() => void load()}>Tentar de novo</Button>}
      </div>}
      {status && <div role="status" className="form-hint">{status}</div>}
      {!settings && !error && <p role="status">Carregando configurações…</p>}
      {settings && screen === SettingsScreen.ATTENDANCE_MENU && <AttendanceMenuSettings municipalityId={municipalityId} settings={menu} editWelcome={() => {
        onOpenMessages();
        setEditing(AttendanceNotice.WELCOME);
      }} />}
      {settings && screen === SettingsScreen.ATTENDANCE_HOURS && <HoursSettings {...props} onDirtyChange={onDirtyChange} />}
      {settings && screen === SettingsScreen.ATTENDANCE_MESSAGES && <NoticeSettings {...props} editing={editing} onEdit={(key) => { if (key) clear(); setEditing(key); }} />}
      {settings && screen === SettingsScreen.ATTENDANCE_INACTIVITY && <InactivitySettings {...props} onDirtyChange={onDirtyChange} />}
    </>
  );
}
