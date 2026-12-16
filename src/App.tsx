import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { api, apiErrorMessage } from "./api";
import { Activity, BarChart3, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, HeartHandshake, KeyRound, LayoutDashboard, LogOut, MapPin, Menu, MessageCircle, ClipboardList, Search, Settings, ShieldCheck } from "lucide-react";
import "./styles.css";
import type { AnyRecord } from "./types";
import { CONFIG_KEYS, GLOBAL_MUNICIPALITY_FILTER_KEY, aiProviderOptions, filterByMunicipalityScope, getItemMunicipalityId, initialAiSettings } from "./domain";
import { EmptyState } from "./components/ui";
import { Button } from "./components/button";
import { CloseButton } from "./components/close-button";
import { Input } from "./components/input";
import { useModalFocus } from "./components/modal-focus";
import { useMediaQuery } from "./components/use-media-query";
import { WorkspaceMobileNavigation } from "./components/workspace-mobile-navigation";
import { ToastContainer } from "./components/toast-container";
import { useToastQueue } from "./features/notifications/use-toast-queue";
import { createRequestDocumentDataUrl } from "./features/municipal-documents/request-document-pdf";
import { downloadAnimalHistoryPdf } from "./features/municipal-documents/animal-history-pdf";
import { ClinicalRecordPermission } from "../shared/animal-history-contract.js";
import { loadMunicipalityRecord } from "./features/municipal-documents/document-municipality";
import { isGlobalRole, isMasterRole } from "./utils";
import { AccessRequestsView } from "./features/access-requests/access-requests-view";
import { AgendaView } from "./features/agenda/agenda-view";
import { canEditRequests } from "./features/request-actions/request-actions";
import { ReportsView } from "./features/reports/reports-view";
import { StaffNotificationBell } from "./features/staff-notifications/staff-notification-bell";
import type { AdoptionVisit } from "./features/adoption/adoption-visit-data";
import { SidebarMunicipalityBrand } from "./components/sidebar-municipality-brand";
import { REQUESTS_MENU_ITEM } from "../shared/staff-notifications-contract.js";
import { canOpenAttendanceDesk } from "./features/whatsapp-attendance/attendance-format";
import { AccessRequestStatus } from "../shared/access-request-contract.js";
import { readAccessLink } from "../shared/request-access-contract.js";
import { MUNICIPALITY_OPTION } from "./features/registered-animals/use-request-options";
import { useSession } from "./features/tutor-access/use-session";
import { readWorkspaceLocation, resolveSettingsLocation, resolveWorkspaceView, saveWorkspaceLocation, selectedClinicalAnimal, visibleSettingsSections } from "./features/workspace/workspace-navigation";
import { hasWorkspaceAction, hasWorkspaceMenu, SettingsScreen, WorkspaceAction, WorkspaceConfig, WorkspaceMenu } from "../shared/config-permission-contract.js";
import { PasswordChangeForm } from "./features/tutor-access/password-change-form";
import { TutorArea } from "./features/tutor-access/tutor-area";
import { SessionBoundary } from "./features/tutor-access/session-boundary";
import { useSharedAdoption } from "./features/adoption-share/use-shared-adoption";
import { bindProcedureIntent } from "./features/registered-animals/procedure-intent";
import type { ProcedureIntent } from "./features/registered-animals/procedure-intent";
import { buildRequestPayload } from "./features/registered-animals/request-payload";
import { scopeConfigItems } from "./features/config-catalog/municipality-config";
import { useWorkspaceConfiguration } from "./features/config-catalog/use-workspace-configuration";
import { useWorkspaceRequests } from "./features/workspace/use-workspace-requests";
import { PublicHome } from "./features/public-home/public-home";
import { usePublicMunicipality } from "./features/public-home/use-public-municipality";
import { ProcedureRequestForm } from "./features/procedure-request/procedure-request-form-entry";
import { normalizeScheduleRule } from "../shared/schedule-contract.js";
import { canManagePublicAnimalFlows } from "./features/animal-services/animal-flow-permissions";
import { TutorDashboard } from "./features/tutor-access/tutor-dashboard";
import { canManageAiSettings, userRoleLabel } from "./features/workspace/workspace-roles";
import { RequestDashboard } from "./features/workspace/request-dashboard";
import { WorkspaceSettings } from "./features/workspace/workspace-settings";

const AdoptionView = lazy(() => import("./features/adoption/adoption-view")
  .then(({ AdoptionView }) => ({ default: AdoptionView })));
const WhatsappAttendanceView = lazy(() => import("./features/whatsapp-attendance/whatsapp-attendance-view")
  .then(({ WhatsappAttendanceView }) => ({ default: WhatsappAttendanceView })));
// The dashboard and its chart library load only when someone opens it, so the public form does not carry them.
const ClinicalRecordView = lazy(() => import("./features/clinical-records/clinical-record-view").then((module) => ({ default: module.ClinicalRecordView })));
const DashboardView = lazy(() => import("./features/dashboard/dashboard-view").then((module) => ({ default: module.DashboardView })));

const menu = [
  { id: "dashboard", label: "Dashboard", icon: BarChart3 },
  { id: "admin", label: "Solicitações", icon: LayoutDashboard },
  { id: "credenciamento", label: "Credenciamentos", icon: ClipboardList },
  { id: "agenda", label: "Agenda", icon: CalendarDays },
  { id: "adocao", label: "Adoção", icon: HeartHandshake },
  { id: ClinicalRecordPermission.READ, label: "Registro de animais", icon: ClipboardList },
  { id: "relatorios", label: "Relatórios", icon: Activity },
  { id: WorkspaceMenu.SETTINGS, label: "Configurações", icon: Settings },
];
const mobileWorkspaceQuery = "(max-width: 1120px)";
const settingsNavLabelClassName = "tw:min-w-0 tw:flex-1 tw:leading-snug tw:[overflow-wrap:anywhere]";
// The WhatsApp service desk has its own entry above the account card, outside the main menu.
const ATTENDANCE_DESK_VIEW = "whatsapp";

export default function App() {
  const session = useSession();
  const [procedureIntent, setProcedureIntent] = useState<ProcedureIntent | null>(null);
  const accept = useCallback((user) => { setProcedureIntent((current) => bindProcedureIntent(current, user)); session.accept(user); }, [session.accept]);
  const logout = useCallback(() => { setProcedureIntent(null); session.logout(); }, [session.logout]);
  useEffect(() => { if (session.ready && !session.user) setProcedureIntent((current) => current?.ownerId ? null : current); }, [session.ready, session.user]);
  return <SessionBoundary session={{ ...session, accept, logout }}
    renderTutor={(user) => <TutorArea key={user.id} user={user} intent={procedureIntent} onIntentConsumed={() => setProcedureIntent(null)} onSession={accept} onLogout={logout} downloadRecordPdf={async (record) => downloadAnimalHistoryPdf(record, await loadMunicipalityRecord(user.municipalityId || ""))} createRequirement={createRequestDocumentDataUrl} renderRequests={(rows, replaceDocument) => <TutorDashboard requests={rows} currentUser={user} replaceDocument={replaceDocument} />}
      renderForm={(input) => {
        const options = (key: string) => {
          const value = input.options[key];
          return Array.isArray(value) ? value : [];
        };
        const municipalityId = user.municipalityId || "";
        return (
          <ProcedureRequestForm
            key={input.context?.animal.id || "new-animal"}
            createRequest={(payload) => api.createRequest(buildRequestPayload(payload, user))}
            currentUser={user}
            selectedMunicipalityId={municipalityId}
            initialMunicipalityId={municipalityId}
            municipality={input.options[MUNICIPALITY_OPTION]}
            initialScheduleSelection={input.intent?.scheduleSelection}
            initialType={input.context?.requestTypes.find((type) => type.id === input.requestTypeId)?.name || input.intent?.requestTypeId || ""}
            onBack={input.onBack}
            onDone={input.onDone}
            requestTypes={input.context?.requestTypes || options(CONFIG_KEYS.requestTypes)}
            documentTypes={input.context?.documentTypes || options(CONFIG_KEYS.documentTypes)}
            speciesOptions={options(CONFIG_KEYS.species)}
            breeds={options(CONFIG_KEYS.breeds)}
            neighborhoods={options(CONFIG_KEYS.neighborhoods)}
            aiSettings={input.options.ai || initialAiSettings}
            registeredContext={input.context}
            contextLoading={input.contextLoading}
            onRequestTypeChange={input.onRequestTypeChange}
          />
        );
      }}
    />}
    renderWorkspace={(user) => <ApplicationWorkspace key={user?.id || "public"} currentUser={user} setCurrentUser={accept} onProcedureIntent={setProcedureIntent} />} />;
}

function ApplicationWorkspace({ currentUser, setCurrentUser, onProcedureIntent }: AnyRecord) {
  const userId: string | undefined = currentUser?.id;
  const [location, setLocation] = useState(() => readWorkspaceLocation(userId));
  const [aiConfig, setAiConfig] = useState<{ scope: string; settings: AnyRecord | null } | null>(null);
  const [aiConfigAttempt, setAiConfigAttempt] = useState(0);
  const [scheduleDays, setScheduleDays] = useState<AnyRecord[]>([]);
  const [loadedSchedule, setLoadedSchedule] = useState<{ scope: string; error: string }>();
  const [scheduleRevision, setScheduleRevision] = useState(0);
  const [accessAttempt, setAccessAttempt] = useState(0);
  const [accreditedUserId, setAccreditedUserId] = useState("");
  const clearAccreditedUser = useCallback(() => setAccreditedUserId(""), []);
  const [notificationRequest, setNotificationRequest] = useState<AnyRecord | null>(null);
  const [adoptionFromAgenda, setAdoptionFromAgenda] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const usesMobileMenu = useMediaQuery(mobileWorkspaceQuery);
  const sidebar = useRef<HTMLElement>(null);
  const sidebarTrigger = useRef<HTMLButtonElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const [accessLink, setAccessLink] = useState(() => readAccessLink(window.location.search));
  const [globalMunicipalityFilterId, setGlobalMunicipalityFilterId] = useState(localStorage.getItem(GLOBAL_MUNICIPALITY_FILTER_KEY) || "");
  const activeMunicipalityId = isGlobalRole(currentUser?.role) ? globalMunicipalityFilterId : currentUser?.municipalityId || "";
  const scheduleMunicipality = isGlobalRole(currentUser?.role) ? "" : currentUser?.municipalityId || "";
  const scheduleScope = JSON.stringify([currentUser?.id, scheduleMunicipality, scheduleRevision]);
  const { toasts, showToast, dismissToast } = useToastQueue(JSON.stringify([currentUser?.id, activeMunicipalityId]));
  const [globalSearch, setGlobalSearch] = useState("");
  const [configMenuOpen, setConfigMenuOpen] = useState(() => location.view === "config");
  const [expandedConfigItem, setExpandedConfigItem] = useState<string>();
  // Navigation started by a notification can finish after an editor opens.
  const attendanceLock = useRef("");
  const setAttendanceLock = useCallback((message: string) => { attendanceLock.current = message; }, []);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem("sidebar-collapsed") === "true");
  const [sidebarResetOpen, setSidebarResetOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const mobileDialogOpen = Boolean(currentUser && usesMobileMenu && mobileOpen);

  useEffect(() => {
    if (userId) saveWorkspaceLocation(userId, location);
  }, [userId, location]);

  // Leaving the phone layout closes its menu.
  useEffect(() => {
    if (!usesMobileMenu) setMobileOpen(false);
  }, [usesMobileMenu]);

  useEffect(() => {
    if (sidebar.current) sidebar.current.inert = usesMobileMenu && !mobileOpen;
  }, [usesMobileMenu, mobileOpen, currentUser]);
  useModalFocus(sidebar, mobileDialogOpen, sidebarTrigger.current);
  // A shared adoption link always opens the public page on the animal: main.tsx makes that page ignore a saved session.
  const sharedAdoption = useSharedAdoption(handleMunicipalitySelect);
  const { municipalities: publicMunicipalities, selectedMunicipalityId, selectMunicipality } =
    usePublicMunicipality(!currentUser, accessLink?.slug, Boolean(sharedAdoption.id));

  useEffect(() => {
    if (accessLink) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [accessLink]);

  const handleGlobalMunicipalityFilter = useCallback((id: string) => {
    setGlobalMunicipalityFilterId(id);
    setNotificationRequest(null);
    setGlobalSearch("");
    setLocation((current) => current.clinicalRecord && current.clinicalRecord.municipalityId !== id
      ? { ...current, clinicalRecord: undefined } : current);
    if (id) {
      localStorage.setItem(GLOBAL_MUNICIPALITY_FILTER_KEY, id);
    } else {
      localStorage.removeItem(GLOBAL_MUNICIPALITY_FILTER_KEY);
    }
  }, []);

  const {
    requestTypes, setRequestTypes, documentTypes, setDocumentTypes, speciesOptions, setSpeciesOptions,
    breeds, setBreeds, neighborhoods, setNeighborhoods, municipalities, setMunicipalities,
    scheduleRules, setScheduleRules, permissionGroups, setPermissionGroups, teams, setTeams, tenantConfigReady,
  } = useWorkspaceConfiguration(currentUser, handleGlobalMunicipalityFilter);

  const currentTeamUser = (teams.users || []).find((user) => userId && user.id === userId);
  const currentPermissionGroup = permissionGroups.find((group) => group.id === currentTeamUser?.permissionGroupId && group.active !== false);
  const isWorkspaceAdministrator = canManageAiSettings(currentUser?.role);
  const canUsePermissions = Boolean(currentPermissionGroup && !isWorkspaceAdministrator);
  const aiConfigMunicipalityId = currentUser
    ? (isGlobalRole(currentUser.role) ? globalMunicipalityFilterId : currentUser.municipalityId || "")
    : selectedMunicipalityId;
  const aiConfigScope = `${currentUser?.id || ""}:${currentUser?.role || ""}:${aiConfigMunicipalityId}`;
  const scopedAiConfig = aiConfig?.scope === aiConfigScope ? aiConfig : null;
  const aiSettings = scopedAiConfig?.settings || initialAiSettings;
  const aiConfigStatus = !aiConfigMunicipalityId ? "unselected" : !scopedAiConfig ? "loading" : scopedAiConfig.settings ? "ready" : "error";

  function retryAiConfig() {
    setAiConfig(null);
    setAiConfigAttempt((attempt) => attempt + 1);
  }

  function setAiSettings(update: React.SetStateAction<AnyRecord>) {
    setAiConfig((current) => {
      if (current?.scope !== aiConfigScope || !current.settings) return current;
      return { ...current, settings: typeof update === "function" ? update(current.settings) : update };
    });
  }

  useEffect(() => {
    if (!aiConfigMunicipalityId) return;
    let cancelled = false;
    api.getConfig("ai", aiConfigMunicipalityId).then((saved) => {
      if (cancelled) return;
      if (saved !== null && typeof saved?.hasApiKey !== "boolean") throw new Error("Incomplete AI settings");
      const safeSaved = saved && typeof saved === "object" ? saved : {};
      const merged = { ...initialAiSettings, ...safeSaved, active: Boolean(safeSaved.active) };
      const validModels = aiProviderOptions[merged.provider]?.models || [];
      if (validModels.length && !validModels.includes(merged.model)) merged.model = validModels[0];
      setAiConfig({ scope: aiConfigScope, settings: merged });
    }).catch(() => {
      if (!cancelled) setAiConfig({ scope: aiConfigScope, settings: null });
    });
    return () => { cancelled = true; };
  }, [aiConfigMunicipalityId, aiConfigScope, aiConfigAttempt]);

  useEffect(() => {
    if (!currentUser?.id || isGlobalRole(currentUser.role)) return;
    let cancelled = false;
    api.getMunicipalities().then((list) => {
      if (!cancelled) setMunicipalities(Array.isArray(list) ? list : []);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [currentUser?.id, currentUser?.role]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    api.getSchedule(scheduleMunicipality, controller.signal).then((days) => {
      if (controller.signal.aborted) return;
      setScheduleDays(Array.isArray(days) ? days : []);
      setLoadedSchedule({ scope: scheduleScope, error: "" });
    }).catch((error) => {
      if (!controller.signal.aborted) setLoadedSchedule({
        scope: scheduleScope, error: apiErrorMessage(error, "Não foi possível carregar a agenda."),
      });
    });
    return () => controller.abort();
  }, [userId, scheduleMunicipality, scheduleScope]);

  function recordScheduleRuleSave({ rule, days }: { rule: AnyRecord; days: AnyRecord[] }) {
    const isSameMunicipality = (item: AnyRecord) => getItemMunicipalityId(item) === rule.municipalityId;
    const isSameRule = (item: AnyRecord) => isSameMunicipality(item) && item.id === rule.id;
    const savedRule = normalizeScheduleRule(rule);
    setScheduleRules((current) => current.some(isSameRule)
      ? current.map((item) => isSameRule(item) ? savedRule : item)
      : [savedRule, ...current]);
    setScheduleDays((current) => [
      ...current.filter((day) => !(isSameMunicipality(day) && (day.scheduleRuleId || day.schedule_rule_id) === rule.id)),
      ...days,
    ]);
    setScheduleRevision((current) => current + 1);
  }

  async function patchRequest(requestId, patch, historyNote = "", municipalityId = "") {
    const updated = await api.patchRequest(requestId, historyNote ? { ...patch, history_note: historyNote } : patch, activeMunicipalityId || municipalityId);
    return recordWorkspaceRequest(updated);
  }

  async function runProcedureAction(requestId, action, municipalityId = "") {
    const updated = await api.runProcedureAction(requestId, action, activeMunicipalityId || municipalityId);
    return recordWorkspaceRequest(updated);
  }

  async function createRequest(payload) {
    try {
      const newRequest = await api.createRequest(buildRequestPayload(payload, currentUser));
      registerCreatedRequest(newRequest, { openAdmin: Boolean(currentUser) });
      return newRequest;
    } catch (err) {
      console.error("Erro ao criar solicitação:", err);
      throw err;
    }
  }

  async function reviewAccessRequest(requestId, decision) {
    try {
      const updated = await api.reviewAccessRequest(requestId, decision, activeMunicipalityId);
      if (updated.status === AccessRequestStatus.APPROVED) void refreshAccreditedUsers(updated.municipalityId).catch(() => {});
      return updated;
    } finally {
      setAccessAttempt((attempt) => attempt + 1);
    }
  }

  async function refreshAccreditedUsers(municipalityId: string) {
    const [team, groups] = await Promise.all([api.getConfig(CONFIG_KEYS.teams, municipalityId), api.getConfig(CONFIG_KEYS.permissionGroups, municipalityId)]);
    const municipality = municipalities.find((item) => item.id === municipalityId) || { id: municipalityId };
    setTeams((current) => ({
      sectors: [...current.sectors.filter((item) => getItemMunicipalityId(item) !== municipalityId), ...scopeConfigItems(team?.sectors, municipality)],
      users: [...current.users.filter((item) => getItemMunicipalityId(item) !== municipalityId), ...scopeConfigItems(team?.users, municipality)],
    }));
    setPermissionGroups((current) => [...current.filter((item) => getItemMunicipalityId(item) !== municipalityId), ...scopeConfigItems(groups, municipality)]);
    return team;
  }

  function registerCreatedRequest(newRequest, options: AnyRecord = {}) {
    const normalized = recordWorkspaceRequest(newRequest);
    if (options.openAdmin && canManagePublicAnimalFlows(currentUser?.role)) navigateWorkspace(REQUESTS_MENU_ITEM);
    return normalized;
  }

  function handleMunicipalitySelect(id: string) {
    onProcedureIntent(null);
    selectMunicipality(id);
  }

  function closeSidebarReset() { setSidebarResetOpen(false); }

  function openMobileMenu(event: React.MouseEvent<HTMLButtonElement>) {
    sidebarTrigger.current = event.currentTarget;
    setMobileOpen(true);
  }

  function canLeaveSettings() {
    if (!attendanceLock.current) return true;
    setMobileOpen(false);
    showToast({ title: attendanceLock.current, tone: "warning" });
    return false;
  }

  function navigateWorkspace(id: string) {
    if (!canLeaveSettings()) return false;
    setConfigMenuOpen(false);
    setLocation((current) => current.view === id && id !== "config" ? current : { view: id });
    setMobileOpen(false);
    return true;
  }

  function navigateConfig(configArea: string, configTab: string) {
    if (configTab !== selectedSettingsScreen?.id && !canLeaveSettings()) return false;
    setExpandedConfigItem(undefined);
    setLocation({ view: WorkspaceMenu.SETTINGS, configArea, configTab });
    setMobileOpen(false);
    return true;
  }

  // Opens a request in its process, from the notices of the team or from the WhatsApp desk.
  function openWorkspaceRequest(request: AnyRecord) {
    const municipalityId = getItemMunicipalityId(request);
    if (!municipalityId || (activeMunicipalityId && municipalityId !== activeMunicipalityId)) return;
    if (!navigateWorkspace(REQUESTS_MENU_ITEM)) return;
    if (!activeMunicipalityId && isGlobalRole(currentUser?.role)) handleGlobalMunicipalityFilter(municipalityId);
    setNotificationRequest(recordWorkspaceRequest(request));
  }

  const canReadClinicalRecord = canEditRequests(currentUser?.role) && (isGlobalRole(currentUser?.role)
    || (canUsePermissions ? hasWorkspaceMenu(currentPermissionGroup, ClinicalRecordPermission.READ)
      : currentUser?.role === "admin_municipal"));
  const workspaceReady = Boolean(currentUser && (isGlobalRole(currentUser.role) || tenantConfigReady));
  const visibleMenu = workspaceReady ? menu.filter((item) => {
    if (item.id === WorkspaceMenu.ANIMALS) return canReadClinicalRecord;
    if (canUsePermissions) return hasWorkspaceMenu(currentPermissionGroup, item.id);
    return item.id !== WorkspaceMenu.SETTINGS || isWorkspaceAdministrator;
  }) : [];
  const canPerformRequestAction = (action: string) => canEditRequests(currentUser?.role)
    && (!canUsePermissions || hasWorkspaceAction(currentPermissionGroup, action));
  const canUseAttendanceDesk = workspaceReady && canOpenAttendanceDesk(currentUser, currentPermissionGroup || null);
  const allowedViews = visibleMenu.map(({ id }) => id);
  if (canUseAttendanceDesk) allowedViews.push(ATTENDANCE_DESK_VIEW);
  const active = resolveWorkspaceView(location.view, allowedViews);
  const requiresMunicipality = [WorkspaceMenu.REQUESTS, WorkspaceMenu.ACCREDITATION, WorkspaceMenu.ADOPTION, WorkspaceMenu.ANIMALS].some((view) => view === active);
  const validMunicipality = isGlobalRole(currentUser?.role)
    ? municipalities.some(({ id, active }) => id === activeMunicipalityId && active !== false)
    : Boolean(activeMunicipalityId);
  const missingMunicipality = requiresMunicipality && !validMunicipality;
  const requestView = active === WorkspaceMenu.REQUESTS;
  const summaryView = [WorkspaceMenu.DASHBOARD, WorkspaceMenu.SCHEDULE, WorkspaceMenu.REPORTS].some((view) => view === active);
  const { requests, status: requestStatus, refresh: refreshRequests, record: recordWorkspaceRequest } =
    useWorkspaceRequests(userId, validMunicipality ? activeMunicipalityId : "", Boolean(userId && (summaryView || (requestView && !missingMunicipality))));

  if (!currentUser) {
    return (
      <PublicHome
        onLogin={(user) => { setAccessLink(null); setCurrentUser(user); }}
        accessLink={accessLink}
        onProcedureIntent={onProcedureIntent}
        onAccessRequest={api.createAccessRequest}
        sharedAdoption={sharedAdoption}
        municipalities={publicMunicipalities}
        selectedMunicipalityId={selectedMunicipalityId}
        onMunicipalitySelect={handleMunicipalitySelect}
        createRequest={createRequest}
        aiSettings={aiSettings}
        onRequestCreated={registerCreatedRequest}
      />
    );
  }

  const settingsSections = visibleMenu.some(({ id }) => id === WorkspaceMenu.SETTINGS) && canEditRequests(currentUser.role)
    ? visibleSettingsSections(isWorkspaceAdministrator, canUsePermissions ? currentPermissionGroup : undefined) : [];
  const usersSection = settingsSections.find((section) => section.screens.some((screen) => screen.id === SettingsScreen.USERS));
  const openAccreditedUser = usersSection ? async (item: AnyRecord) => {
    try {
      const team = await refreshAccreditedUsers(item.municipalityId);
      if (!team?.users?.some((user) => user.id === item.createdUserId)) throw Error("Usuário não encontrado.");
      if (!navigateConfig(usersSection.id, SettingsScreen.USERS)) return;
      if (isGlobalRole(currentUser.role)) handleGlobalMunicipalityFilter(item.municipalityId);
      setAccreditedUserId(item.createdUserId);
    } catch {
      showToast({ title: "Não foi possível abrir a ficha do usuário.", tone: "warning" });
    }
  } : undefined;
  const { section: selectedSettingsSection, screen: selectedSettingsScreen } = resolveSettingsLocation(location,
    active === WorkspaceMenu.SETTINGS ? settingsSections : []);
  const sidebarMunicipality = municipalities.find((municipality) => municipality.id === activeMunicipalityId);
  const scopedMunicipalityId = activeMunicipalityId;
  const scopedRequests = filterByMunicipalityScope(requests, scopedMunicipalityId);
  const scopedScheduleDays = filterByMunicipalityScope(scheduleDays, scopedMunicipalityId);
  const scopedRequestTypes = filterByMunicipalityScope(requestTypes, scopedMunicipalityId);
  const scopedDocumentTypes = filterByMunicipalityScope(documentTypes, scopedMunicipalityId);
  const scopedSpeciesOptions = filterByMunicipalityScope(speciesOptions, scopedMunicipalityId);
  const scopedBreeds = filterByMunicipalityScope(breeds, scopedMunicipalityId);
  const scopedNeighborhoods = filterByMunicipalityScope(neighborhoods, scopedMunicipalityId);
  const scopedScheduleRules = filterByMunicipalityScope(scheduleRules, scopedMunicipalityId);
  const scopedPermissionGroups = filterByMunicipalityScope(permissionGroups, scopedMunicipalityId);
  const scopedTeams = {
    sectors: filterByMunicipalityScope(teams.sectors || [], scopedMunicipalityId),
    users: filterByMunicipalityScope(teams.users || [], scopedMunicipalityId),
  };
  const scopedMunicipalities = scopedMunicipalityId
    ? municipalities.filter((municipality) => municipality.id === scopedMunicipalityId)
    : municipalities;

  const ActiveView = {
    admin: RequestDashboard,
    adocao: AdoptionView,
    agenda: AgendaView,
    credenciamento: AccessRequestsView,
    dashboard: DashboardView,
    relatorios: ReportsView,
    [ClinicalRecordPermission.READ]: canReadClinicalRecord ? ClinicalRecordView : undefined,
    config: WorkspaceSettings,
    [ATTENDANCE_DESK_VIEW]: WhatsappAttendanceView,
  }[active];

  const pageHeadings: Record<string, { title: string; subtitle: string }> = {
    [ClinicalRecordPermission.READ]: { title: "Registro de animais", subtitle: "Consulte os animais do município e seus atendimentos." },
    [ATTENDANCE_DESK_VIEW]: {
      title: "Atendimento WhatsApp",
      subtitle: "Converse com os cidadãos e organize a fila de atendimento.",
    },
    admin: {
      title: "Solicita\u00e7\u00f5es",
      subtitle: "Acompanhe triagem, agenda e atendimento.",
    },
    adocao: {
      title: "Painel de ado\u00e7\u00e3o",
      subtitle: "Acompanhe animais disponíveis, processos de adoção e interessados.",
    },
    agenda: {
      title: "Agenda",
      subtitle: "Organize datas, vagas e visualiza\u00e7\u00f5es do calend\u00e1rio.",
    },
    credenciamento: {
      title: "Credenciamentos",
      subtitle: "Gerencie solicita\u00e7\u00f5es de acesso de organiza\u00e7\u00f5es e respons\u00e1veis.",
    },
    dashboard: {
      title: "Dashboard de gest\u00e3o",
      subtitle: "Leitura geral de solicita\u00e7\u00f5es, agenda, castra\u00e7\u00f5es, ado\u00e7\u00f5es e territ\u00f3rio.",
    },
    relatorios: {
      title: "Relat\u00f3rios",
      subtitle: "Consulte solicitações, animais, procedimentos e tutores.",
    },
    config: {
      title: "Configura\u00e7\u00f5es",
      subtitle: "Ajuste ambiente, usu\u00e1rios, permiss\u00f5es e integra\u00e7\u00f5es.",
    },
  };
  const activePageHeading = pageHeadings[active] || {
    title: "Sistema de castra\u00e7\u00e3o",
    subtitle: "Gest\u00e3o operacional de atendimento animal.",
  };
  const settingsMenu = configMenuOpen ? visibleMenu.find((item) => item.id === "config") : undefined;
  const sidebarMenu = settingsMenu ? [settingsMenu] : visibleMenu;
  const sidebarIsCollapsed = sidebarCollapsed && !usesMobileMenu && !settingsMenu;

  return (
    <div className={`app-shell${sidebarIsCollapsed ? " sidebar-collapsed" : ""}`}>
      <aside
        ref={sidebar}
        id="workspace-sidebar"
        className={`sidebar${mobileDialogOpen ? " open" : ""}${sidebarIsCollapsed ? " collapsed" : ""}`}
        data-managed-dialog={mobileDialogOpen ? "" : undefined}
        role={mobileDialogOpen ? "dialog" : undefined}
        aria-modal={mobileDialogOpen || undefined}
        aria-label={mobileDialogOpen ? "Menu principal" : undefined}
      >
        <div className="brand">
          <SidebarMunicipalityBrand municipality={sidebarMunicipality} defaultLabel={isGlobalRole(currentUser.role) ? "Plataforma" : "Município"} />
          {usesMobileMenu ? (
            <CloseButton aria-label="Fechar menu" onClick={() => setMobileOpen(false)} />
          ) : (
            <Button
              variant="icon"
              className="sidebar-toggle-btn"
              onClick={() => {
                const collapsed = !sidebarIsCollapsed;
                if (collapsed) setConfigMenuOpen(false);
                setSidebarCollapsed(collapsed);
                localStorage.setItem("sidebar-collapsed", String(collapsed));
              }}
              aria-label={sidebarIsCollapsed ? "Expandir menu" : "Recolher menu"}
            >
              <ChevronLeft size={15} aria-hidden="true" className={`sidebar-toggle-icon${sidebarIsCollapsed ? " rotated" : ""}`} />
            </Button>
          )}
        </div>

        <nav aria-label={settingsMenu ? "Configurações" : "Menu principal"}>
          {sidebarMenu.map((item) => {
            const settingsExpanded = item === settingsMenu;
            const Icon = settingsExpanded ? ChevronLeft : item.icon;
            return (
              <React.Fragment key={item.id}>
                <Button
                  variant="custom"
                  className="sidebar-nav-button"
                  title={sidebarIsCollapsed ? item.label : undefined}
                  aria-label={sidebarIsCollapsed ? item.label : undefined}
                  aria-current={!settingsExpanded && active === item.id ? "page" : undefined}
                  aria-expanded={item.id === "config" ? settingsExpanded : undefined}
                  aria-controls={settingsExpanded ? "settings-navigation" : undefined}
                  onClick={() => {
                    if (item.id === "config") {
                      setConfigMenuOpen((open) => !open);
                      return;
                    }
                    navigateWorkspace(item.id);
                  }}
                >
                  <Icon size={18} aria-hidden="true" className="tw:shrink-0" />
                  <span className="tw:min-w-0 tw:flex-1 tw:truncate">{settingsExpanded ? "Voltar ao menu" : item.label}</span>
                  {item.id === "config" && !settingsExpanded && (
                    <ChevronRight className="sidebar-chevron" size={16} aria-hidden="true" />
                  )}
                </Button>
                {settingsExpanded && (
                  <div className="sidebar-subnav" id="settings-navigation" role="group" aria-label="Subabas de configurações">
                    {settingsSections.length === 0 && <p className="tw:m-0 tw:p-2 tw:text-sm tw:text-ui-muted">Nenhuma tela disponível.</p>}
                    {settingsSections.map((subitem) => {
                      const showing = selectedSettingsSection?.id === subitem.id;
                      const expanded = (expandedConfigItem ?? selectedSettingsSection?.id) === subitem.id;
                      return (
                        <div key={subitem.id} className="config-nav-section">
                          <Button
                            variant="custom"
                            className="sidebar-nav-button settings-nav-button"
                            aria-current={subitem.direct && showing ? "page" : undefined}
                            aria-expanded={!subitem.direct ? expanded : undefined}
                            aria-controls={!subitem.direct && expanded ? `settings-tabs-${subitem.id}` : undefined}
                            onClick={() => {
                              if (!subitem.direct) {
                                setExpandedConfigItem(expanded ? "" : subitem.id);
                                return;
                              }
                              navigateConfig(subitem.id, subitem.screens[0].id);
                            }}
                          >
                            <span className={settingsNavLabelClassName}>{subitem.label}</span>
                            {!subitem.direct && (
                              <ChevronRight size={13} aria-hidden="true" className={`tw:shrink-0 tw:motion-safe:transition-transform${expanded ? " tw:rotate-90" : ""}`} />
                            )}
                          </Button>
                          {!subitem.direct && expanded && (
                            <div className="config-nav-children" id={`settings-tabs-${subitem.id}`}>
                              {subitem.screens.map((tab) => (
                                <Button
                                  key={tab.id}
                                  variant="custom"
                                  className="sidebar-nav-button settings-nav-button"
                                  aria-current={showing && selectedSettingsScreen?.id === tab.id ? "page" : undefined}
                                  onClick={() => navigateConfig(subitem.id, tab.id)}
                                >
                                  <span className={settingsNavLabelClassName}>{tab.label}</span>
                                </Button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {canUseAttendanceDesk && (
          <div className="tw:grid">
            <Button
              variant="custom"
              className="sidebar-nav-button"
              title={sidebarIsCollapsed ? "Atendimento WhatsApp" : undefined}
              aria-label={sidebarIsCollapsed ? "Atendimento WhatsApp" : undefined}
              aria-current={active === ATTENDANCE_DESK_VIEW ? "page" : undefined}
              onClick={() => navigateWorkspace(ATTENDANCE_DESK_VIEW)}
            >
              <MessageCircle size={18} aria-hidden="true" className="tw:shrink-0" />
              <span className="tw:min-w-0 tw:flex-1 tw:truncate">Atendimento WhatsApp</span>
            </Button>
          </div>
        )}

        <div className="sidebar-footer">
          {userMenuOpen && (
            <>
              <Button variant="outline" className="sidebar-action-item tw:w-full tw:justify-start" aria-label="Alterar senha" onClick={() => { setSidebarResetOpen(true); setUserMenuOpen(false); }}>
                <KeyRound size={15} aria-hidden="true" />
                <span>Alterar senha</span>
              </Button>
              <Button variant="outline" className="sidebar-action-item tw:w-full tw:justify-start tw:enabled:hover:text-ui-danger" aria-label="Sair" onClick={() => setCurrentUser(null)}>
                <LogOut size={15} aria-hidden="true" />
                <span>Sair</span>
              </Button>
            </>
          )}
          <Button
            ref={accountButton}
            variant="outline"
            className="sidebar-user-card tw:w-full tw:justify-start tw:gap-2 tw:p-2 tw:text-left tw:aria-expanded:border-ui-accent tw:aria-expanded:bg-ui-accent-soft"
            onClick={() => setUserMenuOpen((v) => !v)}
            aria-label={sidebarIsCollapsed ? "Menu da conta" : undefined}
            aria-expanded={userMenuOpen}
          >
            <span className="sidebar-user-avatar">
              <ShieldCheck size={15} aria-hidden="true" />
            </span>
            <span className="sidebar-user-info">
              <strong>{currentUser.name || "Usuário"}</strong>
              <span>{userRoleLabel(currentUser.role)}</span>
            </span>
            <ChevronDown size={14} className={userMenuOpen ? "sidebar-chevron open" : "sidebar-chevron"} />
          </Button>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <Button variant="icon" className="mobile-menu" onClick={openMobileMenu} aria-label="Abrir menu" aria-controls="workspace-sidebar" aria-expanded={mobileDialogOpen}>
            <Menu size={20} />
          </Button>
          <div className="main-reader">
            <div className="topbar-page-heading">
              <h1>{activePageHeading.title}</h1>
              <p>{activePageHeading.subtitle}</p>
            </div>
          </div>
          <div className="topbar-actions">
            {isGlobalRole(currentUser?.role) && municipalities.length > 0 && (
              <label className="topbar-municipality-filter" aria-label="Filtrar município">
                <MapPin size={18} />
                <select value={missingMunicipality ? "" : globalMunicipalityFilterId} onChange={(event) => {
                  if (canLeaveSettings()) handleGlobalMunicipalityFilter(event.target.value);
                }}>
                  <option value="">{requiresMunicipality ? "Selecione um município" : "Todos os municípios"}</option>
                  {municipalities.filter(({ active }) => !requiresMunicipality || active !== false).map((municipality) => (
                    <option key={municipality.id} value={municipality.id}>
                      {[municipality.name, municipality.state].filter(Boolean).join("/")}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!missingMunicipality && <label className="tw:relative tw:min-w-0 tw:w-[min(32vw,360px)] tw:max-[1120px]:flex-1 tw:max-[760px]:basis-full">
              <Search size={18} aria-hidden="true" className="tw:pointer-events-none tw:absolute tw:left-3 tw:top-1/2 tw:-translate-y-1/2 tw:text-ui-muted" />
              <Input
                className="tw:pl-10"
                type="search"
                aria-label="Buscar no sistema"
                value={globalSearch}
                onChange={(event) => setGlobalSearch(event.target.value)}
                placeholder={active === WorkspaceMenu.ACCREDITATION ? "Protocolo, nome, organização, e-mail, CPF..." : "Protocolo, CPF, tutor, microchip..."}
              />
            </label>}
            {!missingMunicipality && tenantConfigReady && canPerformRequestAction(WorkspaceAction.MANAGE_REQUESTS) && visibleMenu.some((item) => item.id === REQUESTS_MENU_ITEM) && (
              <StaffNotificationBell
                key={activeMunicipalityId}
                municipalityId={activeMunicipalityId}
                onOpenRequest={openWorkspaceRequest}
              />
            )}
          </div>
        </header>

        <Suspense fallback={<p className="dash-empty">Carregando o painel...</p>}>
          {missingMunicipality ? <EmptyState title="Selecione um município" text="Escolha um município no seletor do topo para continuar." />
          : ActiveView ? <ActiveView
            key={requiresMunicipality ? activeMunicipalityId : undefined}
            requests={scopedRequests}
            notificationRequest={notificationRequest}
            setNotificationRequest={setNotificationRequest}
            patchRequest={patchRequest}
            runProcedureAction={runProcedureAction}
            showToast={showToast}
            createRequest={createRequest}
            currentUser={currentUser}
            canQuickAttend={(isMasterRole(currentUser.role) || currentUser.role === "admin_municipal" || canUsePermissions) && canPerformRequestAction(WorkspaceAction.QUICK_ATTENDANCE)}
            canManageRequest={canPerformRequestAction(WorkspaceAction.MANAGE_REQUESTS)}
            canScheduleAdoptionProcedure={visibleMenu.some(({ id }) => id === REQUESTS_MENU_ITEM) && canPerformRequestAction(WorkspaceAction.MANAGE_REQUESTS)}
            canRegisterProcedure={canPerformRequestAction(WorkspaceAction.REGISTER_PROCEDURES)}
            canIssuePrescription={canPerformRequestAction(WorkspaceAction.ISSUE_PRESCRIPTIONS)}
            scheduleDays={scopedScheduleDays}
            scheduleStatus={{
              loading: !tenantConfigReady || loadedSchedule?.scope !== scheduleScope,
              error: loadedSchedule?.scope === scheduleScope ? loadedSchedule.error : "",
            }}
            retrySchedule={() => setScheduleRevision((revision) => revision + 1)}
            requestTypes={scopedRequestTypes}
            documentTypes={scopedDocumentTypes}
            setRequestTypes={setRequestTypes}
            setDocumentTypes={setDocumentTypes}
            speciesOptions={scopedSpeciesOptions}
            setSpeciesOptions={setSpeciesOptions}
            breeds={scopedBreeds}
            setBreeds={setBreeds}
            neighborhoods={scopedNeighborhoods}
            setNeighborhoods={setNeighborhoods}
            refreshRequests={refreshRequests}
            municipalities={scopedMunicipalities}
            setMunicipalities={setMunicipalities}
            aiSettings={aiSettings}
            setAiSettings={setAiSettings}
            aiConfigStatus={aiConfigStatus}
            retryAiConfig={retryAiConfig}
            onScheduleRuleSaved={recordScheduleRuleSave}
            scheduleRules={scopedScheduleRules}
            setScheduleRules={setScheduleRules}
            permissionGroups={scopedPermissionGroups}
            setPermissionGroups={setPermissionGroups}
            teams={scopedTeams}
            setTeams={setTeams}
            onUserSession={setCurrentUser}
            reviewAccessRequest={reviewAccessRequest}
            accessAttempt={accessAttempt}
            onOpenAccreditedUser={openAccreditedUser}
            accreditedUserId={accreditedUserId}
            onAccreditedUserOpened={clearAccreditedUser}
            requestStatus={requestStatus}
            retryRequests={refreshRequests}
            configArea={selectedSettingsSection?.id}
            configTab={selectedSettingsScreen?.id}
            onOpenAttendanceMessages={() => {
              setConfigMenuOpen(true);
              navigateConfig(WorkspaceConfig.ATTENDANCE, SettingsScreen.ATTENDANCE_MESSAGES);
            }}
            onAttendanceLockChange={setAttendanceLock}
            configTitle={selectedSettingsScreen?.label}
            globalSearch={globalSearch}
            {...(active === WorkspaceMenu.REPORTS ? { onReportSearchChange: setGlobalSearch } : {})}
            selectedMunicipalityId={activeMunicipalityId}
            adoptionFromAgenda={adoptionFromAgenda}
            onAdoptionOpened={() => setAdoptionFromAgenda("")}
            openAdoptionFromAgenda={visibleMenu.some(({ id }) => id === WorkspaceMenu.ADOPTION) ? (visit: AdoptionVisit) => {
              if (activeMunicipalityId && visit.municipalityId !== activeMunicipalityId) return;
              if (!activeMunicipalityId && isGlobalRole(currentUser.role)) handleGlobalMunicipalityFilter(visit.municipalityId);
              setAdoptionFromAgenda(visit.adoptionId);
              navigateWorkspace(WorkspaceMenu.ADOPTION);
            } : undefined}
            selectedAnimalId={selectedClinicalAnimal(location, activeMunicipalityId)}
            onSelectAnimal={(animalId: string) => setLocation({ view: ClinicalRecordPermission.READ,
              clinicalRecord: animalId ? { municipalityId: activeMunicipalityId, animalId } : undefined })}
            openRequest={openWorkspaceRequest}
          /> : workspaceReady
            ? <EmptyState title="Nenhuma área disponível" text="Sua conta não tem acesso às áreas do painel." />
            : <p className="dash-empty" role="status">Carregando o painel...</p>}
        </Suspense>
      </main>

      {mobileDialogOpen && (
        <div className="sidebar-overlay" aria-hidden="true" onClick={() => setMobileOpen(false)} />
      )}

      <WorkspaceMobileNavigation items={visibleMenu} active={active} menuOpen={mobileDialogOpen} onNavigate={navigateWorkspace} onOpenMenu={openMobileMenu} />

      {sidebarResetOpen && <PasswordChangeForm modal returnFocus={accountButton.current} onChanged={(user) => { setCurrentUser(user); closeSidebarReset(); }} onCancel={closeSidebarReset} />}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
