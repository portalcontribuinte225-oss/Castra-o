import { NotificationChannel } from "./notification-contract.js";
import { EMAIL_SETTINGS_PERMISSION } from "./email-contract.js";
import { ClinicalRecordPermission } from "./animal-history-contract.js";
import { REQUESTS_MENU_ITEM } from "./staff-notifications-contract.js";
import { ATTENDANCE_PERMISSION_FIELD, AttendancePermission, attendancePermissionLabels } from "./whatsapp-attendance-contract.js";
import { ProcedureAction } from "./request-procedure-contract.js";

// The items of a permission group that open an integration tab. Whoever has the item may also turn the messages of that channel
// on and off and read its contract counter; the integration itself (credentials, test, contract) is the platform's.
export const IntegrationConfigItem = Object.freeze({
  WHATSAPP: "whatsapp_settings",
  SMS: "sms_settings",
  EMAIL: EMAIL_SETTINGS_PERMISSION,
});

// The item of a permission group that opens "Dados Gerais", where the contact, the address, the department and the coat of arms of the
// municipality are edited.
export const GENERAL_DATA_CONFIG_ITEM = "municipalities";

// The item of a permission group that opens "Central de atendimento", where the START menu of the WhatsApp service desk is set up.
export const ATTENDANCE_SETTINGS_CONFIG_ITEM = "attendance_settings";

export const MEDICATION_SETTINGS_CONFIG_ITEM = "medication_settings";

export const WorkspaceMenu = Object.freeze({
  DASHBOARD: "dashboard",
  REQUESTS: REQUESTS_MENU_ITEM,
  SCHEDULE: "agenda",
  ACCREDITATION: "credenciamento",
  ADOPTION: "adocao",
  ANIMALS: ClinicalRecordPermission.READ,
  REPORTS: "relatorios",
  SETTINGS: "config",
});

export const WorkspaceConfig = Object.freeze({
  ENVIRONMENT: "environment",
  GENERAL_DATA: GENERAL_DATA_CONFIG_ITEM,
  USERS: "users",
  SECTORS: "sectors",
  PERMISSIONS: "permissions",
  MEDICATIONS: MEDICATION_SETTINGS_CONFIG_ITEM,
  WHATSAPP: IntegrationConfigItem.WHATSAPP,
  EMAIL: IntegrationConfigItem.EMAIL,
  SMS: IntegrationConfigItem.SMS,
  AI: "ai_settings",
  ATTENDANCE: ATTENDANCE_SETTINGS_CONFIG_ITEM,
});

export const WorkspaceAction = Object.freeze({
  MANAGE_REQUESTS: "manage_requests",
  REGISTER_PROCEDURES: "register_procedures",
  QUICK_ATTENDANCE: "perform_quick_attendance",
  ISSUE_PRESCRIPTIONS: "issue_prescriptions",
  APPROVE_DOSAGES: "approve_dosages",
});

export const WORKSPACE_ACTION_FIELD = "allowedActionItems";

export const PROCEDURE_ACTION_PERMISSIONS = Object.freeze({
  [ProcedureAction.CONFIRM_SCHEDULE]: WorkspaceAction.MANAGE_REQUESTS,
  [ProcedureAction.RESCHEDULE]: WorkspaceAction.MANAGE_REQUESTS,
  [ProcedureAction.NO_SHOW]: WorkspaceAction.REGISTER_PROCEDURES,
  [ProcedureAction.REMOVE]: WorkspaceAction.REGISTER_PROCEDURES,
  [ProcedureAction.CLOSE]: WorkspaceAction.REGISTER_PROCEDURES,
  [ProcedureAction.SAVE]: WorkspaceAction.REGISTER_PROCEDURES,
  [ProcedureAction.PRESCRIPTION]: WorkspaceAction.ISSUE_PRESCRIPTIONS,
  [ProcedureAction.QUICK_ATTENDANCE]: WorkspaceAction.QUICK_ATTENDANCE,
});

const menuItem = (id, label, children = []) => ({ field: "allowedMenuItems", id, label, children });
const configItem = (id, label, children = []) => ({ field: "allowedConfigItems", id, label, children });
const actionItem = (id, label, children = []) => ({ field: WORKSPACE_ACTION_FIELD, id, label, children });
const attendanceItems = (ids) => ids.map((id) => ({ field: ATTENDANCE_PERMISSION_FIELD, id, label: attendancePermissionLabels[id], children: [] }));

export const WORKSPACE_PERMISSION_TREE = Object.freeze([
  menuItem(WorkspaceMenu.DASHBOARD, "Dashboard"),
  menuItem(WorkspaceMenu.REQUESTS, "Solicitações", [
    actionItem(WorkspaceAction.MANAGE_REQUESTS, "Gerenciar solicitações"),
    actionItem(WorkspaceAction.REGISTER_PROCEDURES, "Registrar procedimentos", [actionItem(WorkspaceAction.QUICK_ATTENDANCE, "Atendimento rápido")]),
    actionItem(WorkspaceAction.ISSUE_PRESCRIPTIONS, "Emitir receitas"),
  ]),
  menuItem(WorkspaceMenu.SCHEDULE, "Agenda"),
  menuItem(WorkspaceMenu.ACCREDITATION, "Credenciamentos"),
  menuItem(WorkspaceMenu.ADOPTION, "Adoção"),
  menuItem(WorkspaceMenu.ANIMALS, "Registro de animais"),
  menuItem(WorkspaceMenu.REPORTS, "Relatórios"),
  { field: ATTENDANCE_PERMISSION_FIELD, id: AttendancePermission.ACCESS, label: "Central de Atendimento", children: [
    { id: "attendance-operator", label: "Atender", children: attendanceItems([
      AttendancePermission.ASSIGN, AttendancePermission.TRANSFER, AttendancePermission.CLOSE_REOPEN,
      AttendancePermission.SEND_TEMPLATE, AttendancePermission.VIEW_REQUESTS,
    ]) },
    { id: "attendance-supervision", label: "Supervisionar", children: attendanceItems([
      AttendancePermission.VIEW_ALL_SECTORS, AttendancePermission.VIEW_OTHERS, AttendancePermission.MANAGE_OTHERS,
    ]) },
  ] },
  menuItem(WorkspaceMenu.SETTINGS, "Configurações", [
    configItem(WorkspaceConfig.ENVIRONMENT, "Ambiente"),
    configItem(WorkspaceConfig.GENERAL_DATA, "Dados gerais"),
    { id: "staff-settings", label: "Usuários e setores", children: [configItem(WorkspaceConfig.USERS, "Usuários"), configItem(WorkspaceConfig.SECTORS, "Setores")] },
    configItem(WorkspaceConfig.PERMISSIONS, "Permissões"),
    configItem(WorkspaceConfig.MEDICATIONS, "Medicamentos", [actionItem(WorkspaceAction.APPROVE_DOSAGES, "Aprovar dosagens")]),
    { id: "integrations", label: "Integrações", children: [configItem(WorkspaceConfig.WHATSAPP, "WhatsApp"),
      configItem(WorkspaceConfig.EMAIL, "E-mail"), configItem(WorkspaceConfig.SMS, "SMS"), configItem(WorkspaceConfig.AI, "Inteligência artificial")] },
    configItem(WorkspaceConfig.ATTENDANCE, "Menu da Central"),
  ]),
]);

const REQUEST_ACTIONS = [WorkspaceAction.MANAGE_REQUESTS, WorkspaceAction.REGISTER_PROCEDURES, WorkspaceAction.ISSUE_PRESCRIPTIONS];

export function workspaceActionSelection(group) {
  const stored = group?.[WORKSPACE_ACTION_FIELD];
  if (stored !== undefined) return Array.isArray(stored) ? stored : [];
  const selected = hasWorkspaceMenu(group, WorkspaceMenu.REQUESTS) ? [...REQUEST_ACTIONS] : [];
  // Quick attendance and dosage approval used to depend on the combination of both clinical grants.
  const clinicalWrite = hasWorkspaceMenu(group, WorkspaceMenu.ANIMALS)
    && Array.isArray(group?.allowedConfigItems) && group.allowedConfigItems.includes(ClinicalRecordPermission.WRITE);
  if (clinicalWrite && selected.length) selected.push(WorkspaceAction.QUICK_ATTENDANCE);
  if (clinicalWrite && hasWorkspaceConfig(group, WorkspaceConfig.MEDICATIONS)) selected.push(WorkspaceAction.APPROVE_DOSAGES);
  return selected;
}

export function hasWorkspaceMenu(group, menu) {
  return Array.isArray(group?.allowedMenuItems) && group.allowedMenuItems.includes(menu);
}

export function hasWorkspaceConfig(group, item) {
  return hasWorkspaceMenu(group, WorkspaceMenu.SETTINGS) && Array.isArray(group?.allowedConfigItems) && group.allowedConfigItems.includes(item);
}

export function hasWorkspaceAction(group, action) {
  if (!Object.values(WorkspaceAction).includes(action)) return false;
  const selected = workspaceActionSelection(group);
  if (!selected.includes(action)) return false;
  if (action === WorkspaceAction.APPROVE_DOSAGES) return hasWorkspaceConfig(group, WorkspaceConfig.MEDICATIONS);
  if (!hasWorkspaceMenu(group, WorkspaceMenu.REQUESTS)) return false;
  return action !== WorkspaceAction.QUICK_ATTENDANCE || selected.includes(WorkspaceAction.REGISTER_PROCEDURES);
}

export const CHANNEL_CONFIG_ITEMS = Object.freeze({
  [NotificationChannel.WHATSAPP]: IntegrationConfigItem.WHATSAPP,
  [NotificationChannel.SMS]: IntegrationConfigItem.SMS,
  [NotificationChannel.EMAIL]: IntegrationConfigItem.EMAIL,
});
