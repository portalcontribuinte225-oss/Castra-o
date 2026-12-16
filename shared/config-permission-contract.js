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
  GENERAL_DATA: GENERAL_DATA_CONFIG_ITEM,
  NEIGHBORHOODS: "neighborhoods",
  USERS: "users",
  SECTORS: "sectors",
  PERMISSIONS: "permissions",
  ANIMAL_CLASSIFICATION: "animal_classification",
  REQUEST_SETTINGS: "request_settings",
  SCHEDULE_RULES: "schedule_rules",
  MEDICATIONS: MEDICATION_SETTINGS_CONFIG_ITEM,
  WHATSAPP: IntegrationConfigItem.WHATSAPP,
  EMAIL: IntegrationConfigItem.EMAIL,
  SMS: IntegrationConfigItem.SMS,
  AI: "ai_settings",
  ATTENDANCE: ATTENDANCE_SETTINGS_CONFIG_ITEM,
});

export const LEGACY_ENVIRONMENT_CONFIG_ITEM = "environment";

export const SettingsScreen = Object.freeze({
  GENERAL_DATA: WorkspaceConfig.GENERAL_DATA,
  NEIGHBORHOODS: WorkspaceConfig.NEIGHBORHOODS,
  SECTORS: WorkspaceConfig.SECTORS,
  PERMISSIONS: WorkspaceConfig.PERMISSIONS,
  USERS: WorkspaceConfig.USERS,
  SPECIES: "species",
  BREEDS: "breeds",
  DOCUMENT_TYPES: "documents",
  REQUEST_TYPES: "requests",
  SCHEDULE_RULES: "agenda",
  MEDICATIONS: WorkspaceConfig.MEDICATIONS,
  WHATSAPP: "whatsapp",
  EMAIL: "email",
  SMS: "sms",
  AI: WorkspaceConfig.AI,
  ATTENDANCE_MENU: "attendance_menu",
  ATTENDANCE_HOURS: "attendance_hours",
  ATTENDANCE_MESSAGES: "attendance_messages",
  ATTENDANCE_INACTIVITY: "attendance_inactivity",
});

const setting = (id, label, permission = id, administratorOnly = false) => ({ id, label, permission, administratorOnly });
const section = (id, label, screens, permission = null, direct = false) => ({ id, label, screens, permission, direct });
const directSection = (screen) => section(screen.id, screen.label, [screen], screen.permission, true);

export const WORKSPACE_SETTINGS_SECTIONS = Object.freeze([
  section("municipality", "Município", [
    setting(SettingsScreen.GENERAL_DATA, "Dados gerais"),
    setting(SettingsScreen.NEIGHBORHOODS, "Bairros", WorkspaceConfig.NEIGHBORHOODS, true),
  ]),
  section("staff-settings", "Equipe e acessos", [
    setting(SettingsScreen.SECTORS, "Setores", WorkspaceConfig.SECTORS, true),
    setting(SettingsScreen.PERMISSIONS, "Grupos de permissão", WorkspaceConfig.PERMISSIONS, true),
    setting(SettingsScreen.USERS, "Usuários", WorkspaceConfig.USERS, true),
  ]),
  section(WorkspaceConfig.ANIMAL_CLASSIFICATION, "Classificação animal", [
    setting(SettingsScreen.SPECIES, "Espécies", WorkspaceConfig.ANIMAL_CLASSIFICATION, true),
    setting(SettingsScreen.BREEDS, "Raças", WorkspaceConfig.ANIMAL_CLASSIFICATION, true),
  ], WorkspaceConfig.ANIMAL_CLASSIFICATION),
  section(WorkspaceConfig.REQUEST_SETTINGS, "Solicitações", [
    setting(SettingsScreen.DOCUMENT_TYPES, "Tipos de documentos", WorkspaceConfig.REQUEST_SETTINGS, true),
    setting(SettingsScreen.REQUEST_TYPES, "Tipos de solicitação", WorkspaceConfig.REQUEST_SETTINGS, true),
  ], WorkspaceConfig.REQUEST_SETTINGS),
  directSection(setting(SettingsScreen.SCHEDULE_RULES, "Regras de agenda", WorkspaceConfig.SCHEDULE_RULES, true)),
  directSection(setting(SettingsScreen.MEDICATIONS, "Medicamentos")),
  section("integrations", "Integrações", [
    setting(SettingsScreen.WHATSAPP, "WhatsApp", WorkspaceConfig.WHATSAPP),
    setting(SettingsScreen.EMAIL, "E-mail", WorkspaceConfig.EMAIL),
    setting(SettingsScreen.SMS, "SMS", WorkspaceConfig.SMS),
    setting(SettingsScreen.AI, "IA para documentos", WorkspaceConfig.AI, true),
  ]),
  section(WorkspaceConfig.ATTENDANCE, "Central de Atendimento", [
    setting(SettingsScreen.ATTENDANCE_MENU, "Menu", WorkspaceConfig.ATTENDANCE),
    setting(SettingsScreen.ATTENDANCE_HOURS, "Horários", WorkspaceConfig.ATTENDANCE),
    setting(SettingsScreen.ATTENDANCE_MESSAGES, "Mensagens automáticas", WorkspaceConfig.ATTENDANCE),
    setting(SettingsScreen.ATTENDANCE_INACTIVITY, "Inatividade", WorkspaceConfig.ATTENDANCE),
  ], WorkspaceConfig.ATTENDANCE),
]);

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
  [ProcedureAction.REGISTER_ARRIVAL]: WorkspaceAction.MANAGE_REQUESTS,
  [ProcedureAction.RECORD_WEIGHT]: WorkspaceAction.MANAGE_REQUESTS,
  [ProcedureAction.CONFIRM_MICROCHIP]: WorkspaceAction.REGISTER_PROCEDURES,
  [ProcedureAction.NO_SHOW]: WorkspaceAction.REGISTER_PROCEDURES,
  [ProcedureAction.REMOVE]: WorkspaceAction.REGISTER_PROCEDURES,
  [ProcedureAction.CLOSE]: WorkspaceAction.REGISTER_PROCEDURES,
  [ProcedureAction.SAVE]: WorkspaceAction.REGISTER_PROCEDURES,
  [ProcedureAction.PRESCRIPTION]: WorkspaceAction.ISSUE_PRESCRIPTIONS,
  [ProcedureAction.QUICK_ATTENDANCE]: WorkspaceAction.QUICK_ATTENDANCE,
});

const menuItem = (id, label, children = []) => ({ field: "allowedMenuItems", id, label, children });
const configItem = (id, label, children = []) => ({ field: "allowedConfigItems", id, label, children });
const actionItem = (id, label) => ({ field: WORKSPACE_ACTION_FIELD, id, label, children: [] });
const attendanceItems = (ids) => ids.map((id) => ({ field: ATTENDANCE_PERMISSION_FIELD, id, label: attendancePermissionLabels[id], children: [] }));
const settingsPermissionItems = WORKSPACE_SETTINGS_SECTIONS.map(({ id, label, permission, screens }) => {
  if (!permission) return { id, label, children: screens.map((screen) => configItem(screen.permission, screen.label)) };
  if (permission === WorkspaceConfig.MEDICATIONS) return configItem(permission, label, [actionItem(WorkspaceAction.APPROVE_DOSAGES, "Configurar dosagens")]);
  return configItem(permission, permission === WorkspaceConfig.REQUEST_SETTINGS ? "Configuração de solicitações" : label);
});

export const WORKSPACE_PERMISSION_TREE = Object.freeze([
  menuItem(WorkspaceMenu.DASHBOARD, "Dashboard"),
  menuItem(WorkspaceMenu.REQUESTS, "Solicitações", [
    actionItem(WorkspaceAction.MANAGE_REQUESTS, "Gerenciar solicitações"),
    actionItem(WorkspaceAction.REGISTER_PROCEDURES, "Registrar procedimentos"),
    actionItem(WorkspaceAction.QUICK_ATTENDANCE, "Atendimento rápido"),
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
  menuItem(WorkspaceMenu.SETTINGS, "Configurações", settingsPermissionItems),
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

export function workspaceConfigSelection(items) {
  if (!Array.isArray(items)) return [];
  return [...new Set(items.flatMap((item) => item === LEGACY_ENVIRONMENT_CONFIG_ITEM
    ? [WorkspaceConfig.NEIGHBORHOODS, WorkspaceConfig.ANIMAL_CLASSIFICATION, WorkspaceConfig.REQUEST_SETTINGS, WorkspaceConfig.SCHEDULE_RULES]
    : [item]))];
}

export function hasWorkspaceConfig(group, item) {
  return hasWorkspaceMenu(group, WorkspaceMenu.SETTINGS) && workspaceConfigSelection(group?.allowedConfigItems).includes(item);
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
