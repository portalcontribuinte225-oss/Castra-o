// One option of the START menu. A new option has no id until the server saves it; null sector is the triage queue.
export interface AttendanceMenuOption {
  id: string;
  name: string;
  sectorId: string | null;
}

// An active sector an option may go to, with how many people may take attendances in it.
export interface AttendanceSettingsSector {
  id: string;
  name: string;
  color: string | null;
  attendants: number;
}

export interface AttendanceSettings {
  menu: AttendanceMenuOption[];
  sectors: AttendanceSettingsSector[];
}
