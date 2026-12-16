import React, { useEffect, useRef, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import { ListChecks, ShieldCheck } from "lucide-react";
import type { AnyRecord } from "../../types";
import { CONFIG_KEYS, CONFIG_KEYS_LIST, DEFAULT_DOCUMENT_MINIMUM_CONFIDENCE, filterByMunicipalityScope, getItemMunicipalityId, initialAiSettings, initialBreeds, initialNeighborhoods, initialDocumentTypes, initialMunicipalities, initialRequestTypes, initialSpecies, initialTeams, normalizeDocumentType, textToCriteriaList } from "../../domain";
import { ConfigActiveToggle, ConfigField, ConfigRow, ConfigSectionHeader, ConfigSelectField, ConfigStatusFilter, configFieldStyle, EmptyState, ModalHeader } from "../../components/ui";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { getUserSectorIds, userBelongsToSector } from "../teams/user-sectors";
import { SectorColorField } from "../teams/sector-color-field";
import { NEUTRAL_SECTOR_COLOR } from "../teams/sector-color";
import { updateSectorSettings } from "../teams/sector-settings";
import { readSectorColor } from "../../../shared/sector-color-contract.js";
import { formatPhone, isGlobalRole, isMasterRole, toggleSelection } from "../../utils";
import { ATTENDANCE_PERMISSION_FIELD, toggleAttendancePermission } from "../../../shared/whatsapp-attendance-contract.js";
import { WorkspacePermissionTree } from "../permissions/workspace-permission-tree";
import { AdoptionGallerySetting } from "../adoption/adoption-gallery-setting";
import { BreedChecklist } from "../breeds/breed-checklist";
import { isAccreditedRole } from "../../../shared/access-request-contract.js";
import { BreedsConfig } from "../breeds/breeds-config";
import { NeighborhoodsConfig } from "../neighborhoods/neighborhoods-config";
import { MunicipalityAddressFields } from "../municipality-form/municipality-address-fields";
import { MunicipalityImageField } from "../municipality-form/municipality-image-field";
import { emptyMunicipalityForm, formFromMunicipality, municipalityContactIssue } from "../municipality-form/municipality-address";
import type { MunicipalityForm } from "../municipality-form/municipality-address";
import { WhatsappIntegrationTab } from "../whatsapp-integration/whatsapp-integration-tab";
import { AttendanceSettingsView } from "../attendance-settings/attendance-settings-view";
import { MedicationSettings } from "../medication-settings/medication-settings";
import { SmsSettings } from "../sms/sms-settings";
import { EmailIntegrationTab } from "../email/email-integration-tab";
import { IntegrationConfigItem, SettingsScreen, WorkspaceConfig, WORKSPACE_ACTION_FIELD, workspaceActionSelection, workspaceConfigSelection } from "../../../shared/config-permission-contract.js";
import { canUseIntegration } from "../integrations/integration-access";
import { stripMunicipalityBootstrap } from "../tutor-access/submission-envelope";
import { DocumentReuseScope } from "../../../shared/document-reuse-contract.js";
import { documentPolicyFromForm } from "../registered-animals/document-policy-form";
import { dedupeMunicipalityItems, getMunicipalityLabel, mergeScopedConfigItems, scopeConfigItems, scopeScheduleRules, scopeTenantConfigValue } from "../config-catalog/municipality-config";
import { documentCatalogItem, requestTypeCatalogItem, saveCatalogItem } from "../config-catalog/catalog-items";
import { ScheduleRuleDialog, describeScheduleRule } from "../agenda/schedule-rule-dialog";
import { canManageAiSettings, userRoleLabels } from "./workspace-roles";
import { DocumentAiSettings } from "../config-catalog/document-ai-settings";
import { DocumentButtonPicker, DocumentConfidenceSlider, DocumentCriteriaColumn, SimpleConfigList } from "../config-catalog/catalog-fields";

function defaultMunicipalityUserToTeamUser(user: AnyRecord = {}, municipalityId = "") {
  return {
    id: user.id,
    name: user.name || "Administrador municipal",
    email: user.email || "",
    defaultMunicipalityUser: true,
    sectorIds: Array.isArray(user.sectorIds) ? user.sectorIds : [],
    sectorId: user.sectorId || user.sectorIds?.[0] || "",
    municipalityId: user.municipality_id || user.municipalityId || municipalityId,
    role: "admin_municipal",
    matricula: "",
    cargo: "Administrador municipal",
    active: true,
  };
}

export function WorkspaceSettings({
  requestTypes = initialRequestTypes,
  setRequestTypes,
  documentTypes = initialDocumentTypes,
  setDocumentTypes,
  speciesOptions = initialSpecies,
  setSpeciesOptions,
  breeds = initialBreeds,
  setBreeds,
  neighborhoods = initialNeighborhoods,
  setNeighborhoods,
  municipalities = initialMunicipalities,
  setMunicipalities,
  onScheduleRuleSaved,
  scheduleRules = [],
  setScheduleRules,
  permissionGroups = [],
  setPermissionGroups,
  teams = initialTeams,
  setTeams,
  onUserSession,
  currentUser = null,
  configArea,
  configTab = "",
  configTitle = "",
  onOpenAttendanceMessages,
  onAttendanceLockChange,
  selectedMunicipalityId = "",
  aiSettings = initialAiSettings,
  setAiSettings,
  aiConfigStatus,
  retryAiConfig,
  accreditedUserId,
  onAccreditedUserOpened,
}) {
  const emptyRequestType = { name: "", charged: false, fee: "Gratuito", billingDescription: "", billingAmount: "", billingDueDate: "", active: true, overrideDailyLimit: false, breedIds: [] };
  const [configModal, setConfigModal] = useState(null);
  const [configStatusFilters, setConfigStatusFilters] = useState({});
  const [editingScheduleRule, setEditingScheduleRule] = useState<AnyRecord | null>(null);
  const [editingSpeciesId, setEditingSpeciesId] = useState(null);
  const [editingDocumentId, setEditingDocumentId] = useState(null);
  const [newRequestType, setNewRequestType] = useState<AnyRecord>(emptyRequestType);
  const [editingRequestTypeId, setEditingRequestTypeId] = useState(null);
  const catalogDraftId = useRef("");
  const [catalogSaving, setCatalogSaving] = useState(false);
  const [catalogSaveError, setCatalogSaveError] = useState("");
  const [newSpecies, setNewSpecies] = useState({ name: "", active: true });
  const emptyDocumentForm = {
    name: "",
    expectedDocument: "",
    minimumConfidence: Math.round(DEFAULT_DOCUMENT_MINIMUM_CONFIDENCE * 100),
    useAi: true,
    required: true,
    active: true,
    reuseScope: String(DocumentReuseScope.REQUEST),
    reuseValidityDays: "",
  };
  const [newDocument, setNewDocument] = useState(emptyDocumentForm);
  const [newRequiredCriterion, setNewRequiredCriterion] = useState("");
  const [newRejectionCriterion, setNewRejectionCriterion] = useState("");
  const [newSectorName, setNewSectorName] = useState("");
  const [newSectorActive, setNewSectorActive] = useState(true);
  const [newSectorColor, setNewSectorColor] = useState("");
  const [editingSectorId, setEditingSectorId] = useState(null);
  const [editingSectorMunicipalityId, setEditingSectorMunicipalityId] = useState("");
  const [sectorModal, setSectorModal] = useState(false);
  const [pendingSectorUserIds, setPendingSectorUserIds] = useState<string[]>([]);
  const [sectorSaving, setSectorSaving] = useState(false);
  const [sectorSaveError, setSectorSaveError] = useState("");
  const emptyPermissionGroup = { name: "", active: true, allowedMenuItems: [], allowedConfigItems: [], [WORKSPACE_ACTION_FIELD]: [] };
  const [newPermissionGroup, setNewPermissionGroup] = useState<AnyRecord>(emptyPermissionGroup);
  const [editingPermissionGroupId, setEditingPermissionGroupId] = useState(null);
  const [permissionModal, setPermissionModal] = useState(false);
  const [permissionSaving, setPermissionSaving] = useState(false);
  const [permissionSaveError, setPermissionSaveError] = useState("");
  const emptyTeamUser = { name: "", email: "", sectorIds: [], municipalityId: "", matricula: "", cargo: "", professionalRegistry: "" as string | undefined, senha: "", active: true, permissionGroupId: "" };
  const [newTeamUser, setNewTeamUser] = useState(emptyTeamUser);
  const [newMunicipality, setNewMunicipality] = useState<MunicipalityForm>(emptyMunicipalityForm);
  const [editingMunicipalityId, setEditingMunicipalityId] = useState(null);
  const [municipalitySaving, setMunicipalitySaving] = useState(false);
  const [municipalitySaveStatus, setMunicipalitySaveStatus] = useState("");
  const [editingTeamUserId, setEditingTeamUserId] = useState(null);
  const [savingTeamUser, setSavingTeamUser] = useState(false);
  const [userModal, setUserModal] = useState(false);
  const [registryLoadError, setRegistryLoadError] = useState("");
  useEffect(() => {
    if (!userModal || !editingTeamUserId) return;
    const controller = new AbortController();
    api.getAuthUserRegistry(editingTeamUserId, controller.signal).then(({ professionalRegistry }) => {
      if (!controller.signal.aborted) setNewTeamUser((current) => ({ ...current, professionalRegistry }));
    }).catch(() => {
      if (!controller.signal.aborted) setRegistryLoadError("Não foi possível carregar o CRMV cadastrado.");
    });
    return () => controller.abort();
  }, [userModal, editingTeamUserId]);
  const [userSaveError, setUserSaveError] = useState("");
  const configCurrentTeamUser = (teams.users || []).find((user) => currentUser?.id && user.id === currentUser.id);
  const configCurrentPermissionGroup = permissionGroups.find((group) =>
    group.id === configCurrentTeamUser?.permissionGroupId && group.active !== false
  );
  const canUseConfigPermissions = configCurrentPermissionGroup && !canManageAiSettings(currentUser?.role);
  const canManageIntegrationCredentials = isMasterRole(currentUser?.role);

  const configMunicipalityScopeId = selectedMunicipalityId || currentUser?.municipalityId || "";

  const configStatusFilter = configStatusFilters[configTab] || "active";
  const filterByConfigStatus = (items = []) =>
    items.filter((item) => {
      if (configStatusFilter === "all") return true;
      return configStatusFilter === "active" ? item.active !== false : item.active === false;
    });

  function setConfigStatusFilter(value) {
    setConfigStatusFilters((current) => ({ ...current, [configTab]: value }));
  }

  async function saveScopedConfigCatalog(
    key: string,
    municipalityId: string,
    update: (current: AnyRecord[]) => AnyRecord[],
    setItems: React.Dispatch<React.SetStateAction<AnyRecord[]>>,
  ) {
    if (!municipalityId) throw new Error("Selecione um município para salvar esta configuração.");
    const municipality = municipalities.find((item) => item.id === municipalityId) || { id: municipalityId };
    const current = await api.getConfig(key, municipalityId);
    if (current !== null && !Array.isArray(current)) throw new Error("Não foi possível carregar a configuração atual do município.");
    const saved = await api.setConfig(key, update(scopeConfigItems(current, municipality)), municipalityId);
    if (!Array.isArray(saved?.value)) throw new Error("Não foi possível confirmar o salvamento.");
    setItems((items) => mergeScopedConfigItems(items, scopeConfigItems(saved.value, municipality), municipalityId));
  }

  function newCatalogDraft() {
    catalogDraftId.current = crypto.randomUUID();
    setCatalogSaveError("");
  }

  function openRequestTypeEditor(type?: AnyRecord) {
    newCatalogDraft();
    setEditingRequestTypeId(type?.id ?? null);
    setNewRequestType({ ...emptyRequestType, ...type });
    setConfigModal("requestType");
  }

  function closeCatalogEditor() {
    setCatalogSaveError("");
    setConfigModal(null);
  }

  async function submitCatalogItem(
    key: string, id: string | null, municipalityId: string, item: AnyRecord,
    setItems: React.Dispatch<React.SetStateAction<AnyRecord[]>>,
  ) {
    if (catalogSaving) return;
    setCatalogSaving(true);
    setCatalogSaveError("");
    try {
      const municipality = municipalities.find((entry) => entry.id === municipalityId) || { id: municipalityId };
      const { value, requestTypes: savedTypes } = await saveCatalogItem(key, id ?? catalogDraftId.current, municipality, item, Boolean(id));
      setItems((current) => mergeScopedConfigItems(current, value, municipalityId));
      if (savedTypes) setRequestTypes((current) => mergeScopedConfigItems(current, savedTypes, municipalityId));
      closeCatalogEditor();
    } catch (error) {
      setCatalogSaveError(apiErrorMessage(error, "Não foi possível salvar a configuração."));
    } finally {
      setCatalogSaving(false);
    }
  }

  function saveRequestType(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const municipalityId = newRequestType.municipalityId || configMunicipalityScopeId;
    const defaultDocuments = filterByMunicipalityScope(documentTypes, municipalityId).filter((document) => document.active !== false);
    const item = requestTypeCatalogItem(newRequestType, editingRequestTypeId ? [] : defaultDocuments);
    return submitCatalogItem(CONFIG_KEYS.requestTypes, editingRequestTypeId, municipalityId, item, setRequestTypes);
  }

  function saveDocument(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (catalogSaving) return;
    const { policy, error } = documentPolicyFromForm(newDocument.reuseScope, newDocument.reuseValidityDays);
    if (error) { setCatalogSaveError(error); return; }
    const item = documentCatalogItem({
      ...newDocument, ...policy,
      requiredCriteria: textToCriteriaList(newRequiredCriterion),
      rejectionCriteria: textToCriteriaList(newRejectionCriterion),
    }, Boolean(editingDocumentId));
    return submitCatalogItem(CONFIG_KEYS.documentTypes, editingDocumentId, configMunicipalityScopeId, item, setDocumentTypes);
  }

  function saveSpecies(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return submitCatalogItem(CONFIG_KEYS.species, editingSpeciesId, configMunicipalityScopeId, newSpecies, setSpeciesOptions);
  }

  function openSpeciesModal(species = null) {
    newCatalogDraft();
    if (species) {
      setEditingSpeciesId(species.id);
      setNewSpecies({ name: species.name || "", active: species.active !== false });
    } else {
      setEditingSpeciesId(null);
      setNewSpecies({ name: "", active: true });
    }
    setConfigModal("species");
  }

  function openDocumentModal(document = null) {
    newCatalogDraft();
    if (document) {
      const normalized = normalizeDocumentType(document);
      const rules = normalized.analysisRules || {};
      setEditingDocumentId(normalized.id);
      setNewDocument({
        name: normalized.name || "",
        expectedDocument: rules.expectedDocument || "",
        minimumConfidence: Math.round((Number(rules.minimumConfidence ?? DEFAULT_DOCUMENT_MINIMUM_CONFIDENCE)) * 100),
        useAi: rules.useAi !== false,
        required: normalized.required !== false,
        active: normalized.active !== false,
        reuseScope: normalized.reuseScope,
        reuseValidityDays: normalized.reuseValidityDays == null ? "" : String(normalized.reuseValidityDays),
      });
      setNewRequiredCriterion((Array.isArray(rules.requiredCriteria) ? rules.requiredCriteria : []).join("\n"));
      setNewRejectionCriterion((Array.isArray(rules.rejectionCriteria) ? rules.rejectionCriteria : []).join("\n"));
    } else {
      setEditingDocumentId(null);
      setNewDocument(emptyDocumentForm);
      setNewRequiredCriterion("");
      setNewRejectionCriterion("");
    }
    setConfigModal("document");
  }
  function openMunicipalityModal(municipality = null) {
    if (municipality) {
      setEditingMunicipalityId(municipality.id);
      setNewMunicipality(formFromMunicipality(municipality));
    } else {
      setEditingMunicipalityId(null);
      setNewMunicipality(emptyMunicipalityForm);
    }
    setConfigModal("municipality");
  }

  async function saveMunicipality() {
    if (!newMunicipality.name.trim()) {
      setMunicipalitySaveStatus("Selecione ou informe o município.");
      return;
    }
    const issue = municipalityContactIssue(newMunicipality);
    if (issue) {
      setMunicipalitySaveStatus(issue);
      return;
    }
    if (municipalitySaving) return;
    setMunicipalitySaving(true);
    setMunicipalitySaveStatus(editingMunicipalityId ? "Salvando município..." : "Criando município e usuário padrão...");
    try {
      if (editingMunicipalityId) {
        await patchMunicipality(editingMunicipalityId, newMunicipality);
        setEditingMunicipalityId(null);
        setNewMunicipality(emptyMunicipalityForm);
        setMunicipalitySaveStatus("");
        setConfigModal(null);
        return;
      }
      const created = await api.createMunicipality(newMunicipality);
      const safeCreated = stripMunicipalityBootstrap(created);
      const refreshed = await api.getMunicipalitiesAdmin().catch(() => null);
      setMunicipalities?.((current) => (
        Array.isArray(refreshed)
          ? refreshed
          : [safeCreated, ...current.filter((item) => item.id !== created.id)]
      ));
      if (created.defaultUser?.email) {
        const defaultTeamUser = defaultMunicipalityUserToTeamUser(created.defaultUser, created.id);
        const defaultSector = created.defaultSector
          ? { ...created.defaultSector, municipalityId: created.defaultSector.municipalityId || created.id }
          : null;
        setTeams?.((current) => ({
          ...current,
          sectors: defaultSector
            ? [
              defaultSector,
              ...(current.sectors || []).filter((sector) => !(sector.id === defaultSector.id && getItemMunicipalityId(sector) === created.id)),
            ]
            : current.sectors,
          users: [
            defaultTeamUser,
            ...(current.users || []).filter((user) => user.id !== defaultTeamUser.id),
          ],
        }));
      }
      const createdConfigEntries = await Promise.all(CONFIG_KEYS_LIST.map(async (key) => {
        const value = await api.getConfig(key, created.id).catch(() => null);
        return [key, value];
      }));
      const createdConfigs = Object.fromEntries(createdConfigEntries);
      const createdMunicipalityScope = Array.isArray(refreshed)
        ? refreshed.find((municipality) => municipality.id === created.id) || safeCreated
        : safeCreated;

      setRequestTypes?.((current) => mergeScopedConfigItems(
        current,
        scopeConfigItems(createdConfigs[CONFIG_KEYS.requestTypes], createdMunicipalityScope),
        created.id,
      ));
      setDocumentTypes?.((current) => mergeScopedConfigItems(
        current,
        scopeConfigItems(createdConfigs[CONFIG_KEYS.documentTypes], createdMunicipalityScope),
        created.id,
      ));
      setSpeciesOptions?.((current) => mergeScopedConfigItems(
        current,
        scopeConfigItems(createdConfigs[CONFIG_KEYS.species], createdMunicipalityScope),
        created.id,
      ));
      setBreeds?.((current) => mergeScopedConfigItems(
        current,
        scopeConfigItems(createdConfigs[CONFIG_KEYS.breeds], createdMunicipalityScope),
        created.id,
      ));
      setPermissionGroups?.((current) => mergeScopedConfigItems(
        current,
        scopeConfigItems(createdConfigs[CONFIG_KEYS.permissionGroups], createdMunicipalityScope),
        created.id,
      ));
      setScheduleRules?.((current) => mergeScopedConfigItems(current, scopeScheduleRules(createdConfigs[CONFIG_KEYS.scheduleRules], created.id), created.id));
      setNewMunicipality(emptyMunicipalityForm);
      setMunicipalitySaveStatus("");
      setConfigModal(null);
    } catch (err) {
      console.error("Erro ao criar municipio:", err);
      setMunicipalitySaveStatus(err.message || "Não foi possível salvar o município.");
    } finally {
      setMunicipalitySaving(false);
    }
  }

  async function patchMunicipality(municipalityId, patch) {
    try {
      const updated = await api.updateMunicipality(municipalityId, patch);
      setMunicipalities?.((current) => current.map((item) => (
        item.id === municipalityId ? { ...item, ...patch, ...updated } : item
      )));
      return updated;
    } catch (err) {
      console.error("Erro ao atualizar municipio:", err);
      throw err;
    }
  }

  function closeSectorModal() {
    setSectorModal(false);
    setEditingSectorId(null);
    setEditingSectorMunicipalityId("");
    setPendingSectorUserIds([]);
    setSectorSaveError("");
  }

  async function saveSector(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newSectorName.trim();
    const { valid, color } = readSectorColor(newSectorColor);
    const municipalityId = editingSectorMunicipalityId;
    if (sectorSaving || !name || !valid || !municipalityId) return;

    setSectorSaving(true);
    setSectorSaveError("");
    try {
      const stored = await api.getConfig(CONFIG_KEYS.teams, municipalityId);
      if (stored !== null && (!Array.isArray(stored?.sectors) || !Array.isArray(stored?.users))) {
        throw new Error("Não foi possível carregar os setores e os vínculos do município.");
      }
      const current = scopeTenantConfigValue(stored ?? initialTeams, municipalityId);
      const next = updateSectorSettings(current, {
        sectorId: editingSectorId || `setor_${Date.now()}`,
        municipalityId,
        editing: Boolean(editingSectorId),
        name,
        active: newSectorActive,
        color,
        eligibleUserIds: sectorModalUsers.map((user) => user.id),
        selectedUserIds: pendingSectorUserIds,
      });
      const saved = await api.setConfig(CONFIG_KEYS.teams, next, municipalityId);
      if (!Array.isArray(saved?.value?.sectors) || !Array.isArray(saved?.value?.users)) {
        throw new Error("Não foi possível confirmar o salvamento do setor.");
      }
      const savedTeams = scopeTenantConfigValue(saved.value, municipalityId);
      setTeams?.((teams) => ({
        ...teams,
        sectors: mergeScopedConfigItems(teams.sectors, filterByMunicipalityScope(savedTeams.sectors, municipalityId), municipalityId),
        users: mergeScopedConfigItems(teams.users, filterByMunicipalityScope(savedTeams.users, municipalityId), municipalityId),
      }));
      closeSectorModal();
    } catch (error) {
      setSectorSaveError(error instanceof Error ? error.message : "Não foi possível salvar o setor.");
    } finally {
      setSectorSaving(false);
    }
  }

  function openSectorModal(sector = null) {
    const municipalityId = sector ? getItemMunicipalityId(sector) || configMunicipalityScopeId : configMunicipalityScopeId;
    if (!municipalityId) return;

    setEditingSectorId(sector?.id ?? null);
    setEditingSectorMunicipalityId(municipalityId);
    setNewSectorName(sector?.name || "");
    setNewSectorActive(sector?.active !== false);
    setNewSectorColor(readSectorColor(sector?.color).color || "");
    setPendingSectorUserIds(sector ? (teams.users || [])
      .filter((user) => user.active !== false && getItemMunicipalityId(user) === municipalityId && userBelongsToSector(user, sector.id))
      .map((user) => user.id) : []);
    setSectorSaveError("");
    setSectorModal(true);
  }
  async function savePermissionGroup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newPermissionGroup.name?.trim();
    const municipalityId = newPermissionGroup.municipalityId || configMunicipalityScopeId;
    if (!name || !municipalityId || permissionSaving) return;
    setPermissionSaving(true);
    setPermissionSaveError("");
    try {
      const saved = await api.savePermissionGroup(municipalityId, newPermissionGroup.id, { ...newPermissionGroup, name }, !editingPermissionGroupId);
      if (!Array.isArray(saved?.value)) throw new Error("Não foi possível confirmar o salvamento.");
      const municipality = municipalities.find((item) => item.id === municipalityId) || { id: municipalityId };
      setPermissionGroups?.((current) => mergeScopedConfigItems(current, scopeConfigItems(saved.value, municipality), municipalityId));
      setEditingPermissionGroupId(null);
      setPermissionModal(false);
    } catch (error) {
      setPermissionSaveError(error instanceof Error ? error.message : "Não foi possível salvar o grupo.");
    } finally {
      setPermissionSaving(false);
    }
  }

  function openPermissionModal(group = null) {
    if (!group && !configMunicipalityScopeId) return;
    if (group) {
      setEditingPermissionGroupId(group.id);
      setNewPermissionGroup({
        ...emptyPermissionGroup,
        ...group,
        allowedMenuItems: Array.isArray(group.allowedMenuItems) ? group.allowedMenuItems : [],
        allowedConfigItems: workspaceConfigSelection(group.allowedConfigItems),
        [WORKSPACE_ACTION_FIELD]: workspaceActionSelection(group),
      });
    } else {
      setEditingPermissionGroupId(null);
      setNewPermissionGroup({ ...emptyPermissionGroup, id: crypto.randomUUID(), municipalityId: configMunicipalityScopeId });
    }
    setPermissionSaveError("");
    setPermissionModal(true);
  }

  function togglePermissionList(key, value) {
    setNewPermissionGroup((current) => {
      const list = Array.isArray(current[key]) ? current[key] : [];
      if (key === ATTENDANCE_PERMISSION_FIELD) return { ...current, [key]: toggleAttendancePermission(list, value) };
      return {
        ...current,
        [key]: toggleSelection(list, value),
      };
    });
  }

  async function createTeamUser() {
    if (savingTeamUser || !newTeamUser.name.trim() || !newTeamUser.email.trim()) return false;
    const sectorIds = Array.isArray(newTeamUser.sectorIds) ? newTeamUser.sectorIds : [];
    if (!editingTeamUserId && !newTeamUser.municipalityId) return false;
    setSavingTeamUser(true);
    setUserSaveError("");
    try {
      const saved = await api.upsertAuthUser({
        ...(editingTeamUserId ? { id: editingTeamUserId } : { municipalityId: newTeamUser.municipalityId }),
        active: newTeamUser.active !== false,
        name: newTeamUser.name.trim(),
        email: newTeamUser.email.trim(),
        password: newTeamUser.senha,
        professionalRegistry: newTeamUser.professionalRegistry,
        team: {
          sectorIds,
          matricula: newTeamUser.matricula,
          cargo: newTeamUser.cargo,
          permissionGroupId: newTeamUser.permissionGroupId,
        },
      }, editingTeamUserId === currentUser?.id);
      const savedUser = saved.teamUser;
      if (savedUser) {
        setTeams?.((current) => {
          const users = current.users || [];
          return {
            ...current,
            users: editingTeamUserId
              ? users.map((user) => user.id === editingTeamUserId ? savedUser : user)
              : [...users, savedUser],
          };
        });
      }
      if (saved.session) onUserSession?.(saved.session.user);
      setEditingTeamUserId(null);
      setNewTeamUser(emptyTeamUser);
      return true;
    } catch (err) {
      setUserSaveError(err.message || "Erro ao salvar usuário. Verifique os dados e tente novamente.");
      return false;
    } finally {
      setSavingTeamUser(false);
    }
  }

  function openTeamUserModal(user = null) {
    setRegistryLoadError("");
    setUserSaveError("");
    if (user) {
      const ownAccount = user.id === currentUser?.id ? currentUser : null;
      setEditingTeamUserId(user.id);
      setNewTeamUser({
        name: ownAccount?.name || user.name || "",
        email: ownAccount?.email || user.email || "",
        sectorIds: getUserSectorIds(user),
        municipalityId: getItemMunicipalityId(user) || ownAccount?.municipalityId || "",
        matricula: user.matricula || "",
        cargo: user.cargo || "",
        professionalRegistry: undefined,
        senha: "",
        active: user.active !== false,
        permissionGroupId: user.permissionGroupId || "",
      });
    } else {
      if (!configMunicipalityScopeId) return;
      setEditingTeamUserId(null);
      const defaultGroup = permissionGroups.find((group) => getItemMunicipalityId(group) === configMunicipalityScopeId && group.active !== false)
        || permissionGroups.find((group) => !getItemMunicipalityId(group) && group.active !== false);
      setNewTeamUser({ ...emptyTeamUser, municipalityId: configMunicipalityScopeId, permissionGroupId: defaultGroup?.id || "" });
    }
    setUserModal(true);
  }

  useEffect(() => {
    if (configTab !== SettingsScreen.USERS || !accreditedUserId) return;
    const user = teams.users.find((item) => item.id === accreditedUserId);
    if (user) {
      openTeamUserModal(user);
      onAccreditedUserOpened?.();
    }
  }, [configTab, accreditedUserId, teams.users]);



  function openAgendaModal(rule: AnyRecord | null = null) {
    setEditingScheduleRule(rule);
    setConfigModal("agenda");
  }

  const filteredRequestTypes = filterByConfigStatus(requestTypes);
  const filteredMunicipalities = filterByConfigStatus(municipalities);
  const filteredScheduleRules = filterByConfigStatus(scheduleRules);
  const filteredSpecies = filterByConfigStatus(speciesOptions);
  const filteredDocumentTypes = filterByConfigStatus(documentTypes);
  const filteredSectors = filterByConfigStatus(dedupeMunicipalityItems(teams.sectors || []));
  const filteredTeamUsers = filterByConfigStatus(dedupeMunicipalityItems(teams.users || []));
  const filteredPermissionGroups = filterByConfigStatus(permissionGroups);
  const teamSectorOptions = dedupeMunicipalityItems(teams.sectors || []).filter((sector) =>
    sector.active !== false
    && (!newTeamUser.municipalityId || getItemMunicipalityId(sector) === newTeamUser.municipalityId)
  ).map((sector) => ({ id: sector.id, label: sector.name }));
  const sectorModalUsers = dedupeMunicipalityItems(teams.users || []).filter((user) =>
    user.id && user.active !== false && getItemMunicipalityId(user) === editingSectorMunicipalityId
  );
  const selectedSectorUserCount = sectorModalUsers.filter((user) => pendingSectorUserIds.includes(user.id)).length;
  const managementSubmitStyle = "tw:border-ui-ink tw:bg-[#e8f0fb] tw:font-semibold tw:text-ui-ink tw:enabled:hover:bg-card-page";
  const municipalitySaveFailed = ["Não", "Selecione", "Informe"].some((message) => municipalitySaveStatus.includes(message));
  return (
    <section className="config-workspace">
      {!configTab && <EmptyState title="Nenhuma tela disponível" text="Sua conta não tem acesso às telas de Configurações." />}

      {configTab === SettingsScreen.GENERAL_DATA && (() => {
        const isGlobal = isGlobalRole(currentUser?.role);
        const municipalityRows = isGlobal ? filteredMunicipalities : municipalities;
        return (
          <div className="config-panel wide">
            <ConfigSectionHeader
              title={configTitle}
              createLabel={isGlobal ? "Cadastrar município" : undefined}
              onCreate={isGlobal ? () => openMunicipalityModal() : undefined}
            >
              {isGlobal && (
                <ConfigStatusFilter
                  value={configStatusFilter}
                  onChange={setConfigStatusFilter}
                  activeCount={municipalities.filter((item) => item.active !== false).length}
                  inactiveCount={municipalities.filter((item) => item.active === false).length}
                />
              )}
            </ConfigSectionHeader>
            <div className="config-editor-grid">
              {municipalityRows.length === 0 && <EmptyState title="Nenhum município cadastrado" text="Cadastre um município para liberar um ambiente próprio." />}
              {municipalityRows.map((municipality, index) => (
                <ConfigRow key={municipality.id} onClick={() => openMunicipalityModal(municipality)}>
                  <span className="config-list-index">{index + 1}</span>
                  <span className="config-list-main">
                    <strong>{municipality.name}</strong>
                    <span>{municipality.state || "UF não informada"}</span>
                  </span>
                  <small className={municipality.active === false ? "schedule-status inactive" : "schedule-status active"}>
                    {municipality.active === false ? "Inativo" : "Ativo"}
                  </small>
                </ConfigRow>
              ))}
            </div>
            {configMunicipalityScopeId && <AdoptionGallerySetting key={configMunicipalityScopeId} municipalityId={configMunicipalityScopeId} />}
          </div>
        );
      })()}

      {configTab === SettingsScreen.EMAIL && <EmailIntegrationTab key={configMunicipalityScopeId} municipalityId={configMunicipalityScopeId} master={isMasterRole(currentUser?.role)} canManage={canUseIntegration(Boolean(canUseConfigPermissions), configCurrentPermissionGroup, IntegrationConfigItem.EMAIL, canManageAiSettings(currentUser?.role))} />}

      {configTab === SettingsScreen.SMS && <SmsSettings key={configMunicipalityScopeId} municipalityId={configMunicipalityScopeId} master={isMasterRole(currentUser?.role)} canManage={canUseIntegration(Boolean(canUseConfigPermissions), configCurrentPermissionGroup, IntegrationConfigItem.SMS, canManageAiSettings(currentUser?.role))} />}

      {configTab === SettingsScreen.AI && (
        <DocumentAiSettings key={configMunicipalityScopeId} municipalityId={configMunicipalityScopeId}
          aiSettings={aiSettings} setAiSettings={setAiSettings} aiConfigStatus={aiConfigStatus} retryAiConfig={retryAiConfig}
          canManageIntegrationCredentials={canManageIntegrationCredentials} />
      )}

      {configTab === SettingsScreen.REQUEST_TYPES && (
        <Card className="config-panel wide">
          <ConfigSectionHeader title="Tipos de solicitação" createLabel="Criar tipo" onCreate={() => openRequestTypeEditor()}>
            <ConfigStatusFilter
              value={configStatusFilter}
              onChange={setConfigStatusFilter}
              activeCount={requestTypes.filter((item) => item.active !== false).length}
              inactiveCount={requestTypes.filter((item) => item.active === false).length}
            />
          </ConfigSectionHeader>
          <div className="config-editor-grid">
            {filteredRequestTypes.length === 0 && (
              <EmptyState title="Nenhum tipo configurado" text="Crie os tipos de solicitação que o tutor poderá escolher. Cada tipo define taxa e documentos exigidos." />
            )}
            {filteredRequestTypes.map((type, index) => (
              <ConfigRow key={type.id} onClick={() => openRequestTypeEditor(type)}>
                <span className="config-list-index">{index + 1}</span>
                <span className="config-list-main">
                  <strong>{type.name}</strong>
                  <span>{type.charged ? `Taxa: ${type.billingAmount || type.fee || "-"}` : "Gratuito"} · {(type.documents?.length || 0)} documento(s)</span>
                </span>
                <small className={type.active === false ? "schedule-status inactive" : "schedule-status active"}>
                  {type.active === false ? "Inativo" : "Ativo"}
                </small>
              </ConfigRow>
            ))}
          </div>
        </Card>
      )}

      {configTab === SettingsScreen.SCHEDULE_RULES && (
        <Card className="config-panel wide">
          <ConfigSectionHeader title={configTitle} createLabel="Criar regra" onCreate={() => openAgendaModal()}>
            <ConfigStatusFilter
              value={configStatusFilter}
              onChange={setConfigStatusFilter}
              activeCount={scheduleRules.filter((item) => item.active !== false).length}
              inactiveCount={scheduleRules.filter((item) => item.active === false).length}
            />
          </ConfigSectionHeader>
          <div className="config-editor-grid">
            {filteredScheduleRules.length === 0 && (
              <EmptyState title="Nenhuma agenda cadastrada" text="Crie uma agenda para gerar dias disponíveis para castração." />
            )}
            {filteredScheduleRules.map((rule, index) => (
              <ConfigRow key={JSON.stringify([rule.municipalityId, rule.id])} onClick={() => openAgendaModal(rule)}>
                <span className="config-list-index">{index + 1}</span>
                <span className="config-list-main">
                  <strong>{rule.description}</strong>
                  <span>{describeScheduleRule(rule, getMunicipalityLabel(rule.municipalityId, municipalities))}</span>
                </span>
                <small className={rule.active ? "schedule-status active" : "schedule-status inactive"}>
                  {rule.active ? "Ativo" : "Inativo"}
                </small>
              </ConfigRow>
            ))}
          </div>
        </Card>
      )}

      {configTab === SettingsScreen.SPECIES && (
        <SimpleConfigList title="Espécies" items={filteredSpecies} allItems={speciesOptions} filterValue={configStatusFilter} onFilterChange={setConfigStatusFilter} onCreate={() => openSpeciesModal()} onEdit={openSpeciesModal} />
      )}

      {configTab === SettingsScreen.BREEDS && (
        <BreedsConfig
          items={breeds}
          onSave={(municipalityId, update) => saveScopedConfigCatalog(CONFIG_KEYS.breeds, municipalityId, update, setBreeds)}
          municipalityScopeId={configMunicipalityScopeId}
          speciesOptions={speciesOptions}
        />
      )}

      {configTab === SettingsScreen.NEIGHBORHOODS && (
        <NeighborhoodsConfig
          items={neighborhoods}
          onSave={(municipalityId, update) => saveScopedConfigCatalog(CONFIG_KEYS.neighborhoods, municipalityId, update, setNeighborhoods)}
          municipalityScopeId={configMunicipalityScopeId}
        />
      )}

      {configTab === SettingsScreen.SECTORS && (
        <div className="config-panel wide">
          <ConfigSectionHeader title={configTitle} createLabel="Criar setor" createDisabled={!configMunicipalityScopeId} onCreate={() => openSectorModal()}>
            <ConfigStatusFilter
              value={configStatusFilter}
              onChange={setConfigStatusFilter}
              activeCount={(teams.sectors || []).filter((item) => item.active !== false).length}
              inactiveCount={(teams.sectors || []).filter((item) => item.active === false).length}
            />
          </ConfigSectionHeader>
          {!configMunicipalityScopeId && <p className="helper-text">Selecione um município no topo da página para criar um setor.</p>}
          <div className="team-config-column">
            <div className="team-list config-editor-grid">
              {filteredSectors.length === 0 && (
                <EmptyState title="Nenhum setor cadastrado" text="Crie setores para organizar usuários e atribuições internas." />
              )}
              {filteredSectors.map((sector, index) => {
                const sectorMunicipalityId = getItemMunicipalityId(sector);
                const sectorUsers = dedupeMunicipalityItems(teams.users || []).filter((u) =>
                  getItemMunicipalityId(u) === sectorMunicipalityId && userBelongsToSector(u, sector.id)
                );
                return (
                  <ConfigRow key={`${sectorMunicipalityId}:${sector.id}`} onClick={() => openSectorModal(sector)}>
                    <span className="config-list-index">{index + 1}</span>
                    <span className="config-list-main">
                      <strong className="tw:flex tw:items-center tw:gap-2">
                        <span aria-hidden="true" className="tw:size-2.5 tw:shrink-0 tw:rounded-full tw:border tw:border-solid tw:border-card-border"
                          style={{ backgroundColor: readSectorColor(sector.color).color || NEUTRAL_SECTOR_COLOR }} />
                        {sector.name || "Setor sem nome"}
                      </strong>
                      <span>{sectorUsers.length} usuário(s) vinculado(s){sectorUsers.length > 0 ? ` · ${sectorUsers.map((u) => u.name).join(", ")}` : ""}</span>
                    </span>
                    <small className={sector.active === false ? "schedule-status inactive" : "schedule-status active"}>
                      {sector.active === false ? "Inativo" : "Ativo"}
                    </small>
                  </ConfigRow>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {sectorModal && (
        <ConfigDialogBackdrop>
          <Card as="form" className="workflow-modal config-sector-modal" role="dialog" aria-modal="true" aria-busy={sectorSaving}
            aria-label={editingSectorId ? "Editar setor" : "Criar setor"} onSubmit={saveSector}>
            <ModalHeader
              title={editingSectorId ? "Editar setor" : "Criar setor"}
              onClose={() => { if (!sectorSaving) closeSectorModal(); }}
              actions={<ConfigActiveToggle checked={newSectorActive} disabled={sectorSaving} onChange={setNewSectorActive} />}
            />

            <fieldset className="sector-modal-body" disabled={sectorSaving}>
              <div className="tw:grid tw:gap-3">
                <div className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-start tw:gap-3">
                  <ConfigField label={<>Nome do setor<span className="required-asterisk" aria-hidden="true">*</span></>}
                    required data-dialog-initial-focus value={newSectorName} placeholder="Ex: Triagem documental" onChange={setNewSectorName} />
                  <SectorColorField value={newSectorColor} onChange={setNewSectorColor} />
                </div>
                <div className={configFieldStyle}>
                  <span>Usuários vinculados</span>
                  <MultiSelectDropdown label="Usuários vinculados"
                    items={sectorModalUsers.map((user) => ({ id: user.id, label: user.name || user.email || "Usuário sem nome" }))}
                    selectedIds={pendingSectorUserIds} onChange={setPendingSectorUserIds}
                    placeholder={sectorModalUsers.length ? "Selecione os usuários" : "Nenhum usuário ativo"}
                    emptyText="Nenhum usuário ativo" disableWhenEmpty inlinePanel
                    summary={selectedSectorUserCount > 2 ? `${selectedSectorUserCount} usuários vinculados` : undefined} />
                </div>
                {sectorSaveError && <p className="form-error-msg" role="alert">{sectorSaveError}</p>}
              </div>
            </fieldset>

            <footer className="sector-modal-footer">
              <Button variant="custom" className={managementSubmitStyle} type="submit"
                disabled={sectorSaving || !newSectorName.trim() || !readSectorColor(newSectorColor).valid}>
                {sectorSaving ? "Salvando..." : editingSectorId ? "Salvar" : "Criar setor"}
              </Button>
            </footer>
          </Card>
        </ConfigDialogBackdrop>
      )}
      {configTab === SettingsScreen.PERMISSIONS && (
        <div className="config-panel wide">
          <ConfigSectionHeader title={configTitle} createLabel="Criar grupo" createDisabled={!configMunicipalityScopeId} onCreate={() => openPermissionModal()}>
            <ConfigStatusFilter
              value={configStatusFilter}
              onChange={setConfigStatusFilter}
              activeCount={permissionGroups.filter((item) => item.active !== false).length}
              inactiveCount={permissionGroups.filter((item) => item.active === false).length}
            />
          </ConfigSectionHeader>
          <div className="config-editor-grid">
            {filteredPermissionGroups.length === 0 && (
              <EmptyState title="Nenhum grupo de permissão" text="Crie grupos para controlar menus e áreas de configuração de cada usuário." />
            )}
            {filteredPermissionGroups.map((group, index) => {
              const linkedUsers = (teams.users || []).filter((user) => user.permissionGroupId === group.id);
              return (
                <ConfigRow key={group.id} onClick={() => openPermissionModal(group)}>
                  <span className="config-list-index">{index + 1}</span>
                  <span className="config-list-main">
                    <strong>{group.name || "Grupo sem nome"}</strong>
                    <span>{linkedUsers.length} usuário(s) · Menus: {(group.allowedMenuItems || []).length || 0} · Config: {workspaceConfigSelection(group.allowedConfigItems).length}</span>
                  </span>
                  <small className={group.active === false ? "schedule-status inactive" : "schedule-status active"}>
                    {group.active === false ? "Inativo" : "Ativo"}
                  </small>
                </ConfigRow>
              );
            })}
          </div>
        </div>
      )}

      {configTab === SettingsScreen.USERS && (
        <div className="config-panel wide">
          <ConfigSectionHeader title={configTitle} createLabel="Criar usuário" createDisabled={!configMunicipalityScopeId} onCreate={() => openTeamUserModal()}>
            <ConfigStatusFilter
              value={configStatusFilter}
              onChange={setConfigStatusFilter}
              activeCount={(teams.users || []).filter((item) => item.active !== false).length}
              inactiveCount={(teams.users || []).filter((item) => item.active === false).length}
            />
          </ConfigSectionHeader>
          {!configMunicipalityScopeId && <p className="helper-text">Selecione um município no topo da página para criar um usuário.</p>}
          <div className="team-config-column">
            <div className="team-list config-editor-grid">
              {filteredTeamUsers.length === 0 && (
                <EmptyState title="Nenhum usuário cadastrado" text="Crie usuários internos e vincule cada um a um setor." />
              )}
              {filteredTeamUsers.map((user, index) => (
                <ConfigRow key={`${getItemMunicipalityId(user)}:${user.id}`} onClick={() => openTeamUserModal(user)}>
                  <span className="config-list-index">{index + 1}</span>
                  <span className="config-list-main">
                    <strong>{user.name || "Usuário sem nome"}</strong>
                    <span>{user.email || "Sem e-mail"} · {getMunicipalityLabel(user.municipalityId, municipalities)}
                      {user.accreditationId && isAccreditedRole(user.role) && ` · Credenciado · ${userRoleLabels[user.role]}`}</span>
                  </span>
                  <small className={user.active === false ? "schedule-status inactive" : "schedule-status active"}>
                    {user.active === false ? "Inativo" : "Ativo"}
                  </small>
                </ConfigRow>
              ))}
            </div>
          </div>
        </div>
      )}

      {permissionModal && (
        <ConfigDialogBackdrop>
          <Card as="form" className="workflow-modal config-permission-modal" role="dialog" aria-modal="true" aria-busy={permissionSaving} aria-label={editingPermissionGroupId ? "Editar grupo de permissão" : "Criar grupo de permissão"} onSubmit={savePermissionGroup}>
            <ModalHeader
              title={newPermissionGroup.name || (editingPermissionGroupId ? "Grupo de permissão" : "Novo grupo")}
              onClose={() => { if (!permissionSaving) { setPermissionModal(false); setEditingPermissionGroupId(null); } }}
              actions={
                <ConfigActiveToggle
                  checked={newPermissionGroup.active !== false}
                  disabled={permissionSaving}
                  onChange={(checked) => setNewPermissionGroup((current) => ({ ...current, active: checked }))}
                />
              }
            />

            <div className="permission-modal-body">
              <ConfigField label="Nome do grupo" value={newPermissionGroup.name} disabled={permissionSaving} onChange={(value) => setNewPermissionGroup((current) => ({ ...current, name: value }))} />

              <WorkspacePermissionTree group={newPermissionGroup} onToggle={togglePermissionList} disabled={permissionSaving} />
              {permissionSaveError && <p role="alert" className="form-error-msg">{permissionSaveError}</p>}
            </div>

            <footer className="permission-modal-footer">
              <Button variant="custom" className={managementSubmitStyle} type="submit" disabled={permissionSaving || !newPermissionGroup.name?.trim()}>
                {permissionSaving ? "Salvando..." : "Salvar"}
              </Button>
            </footer>
          </Card>
        </ConfigDialogBackdrop>
      )}
      {userModal && (
        <ConfigDialogBackdrop>
          <Card as="form" className="workflow-modal config-user-modal" role="dialog" aria-modal="true" aria-busy={savingTeamUser} aria-label={editingTeamUserId ? "Editar usuário" : "Criar usuário"} onSubmit={async (e) => { e.preventDefault(); if (await createTeamUser()) setUserModal(false); }}>
            <ModalHeader
              title={editingTeamUserId ? "Editar usuário" : "Criar usuário"}
              onClose={() => { if (!savingTeamUser) { setUserModal(false); setEditingTeamUserId(null); setUserSaveError(""); } }}
              actions={
                <ConfigActiveToggle
                  checked={newTeamUser.active !== false}
                  onChange={(checked) => setNewTeamUser((c) => ({ ...c, active: checked }))}
                />
              }
            />
            <div className="config-management-body config-user-fields">
              <div className="config-user-field-pair">
                <ConfigField label={<>Nome<span className="required-asterisk" aria-hidden="true">*</span></>} required
                  value={newTeamUser.name} placeholder="Nome completo" onChange={(name) => setNewTeamUser((current) => ({ ...current, name }))} />
                <ConfigField label="Nº de matrícula" value={newTeamUser.matricula} placeholder="Ex: 00123"
                  onChange={(matricula) => setNewTeamUser((current) => ({ ...current, matricula }))} />
              </div>
              <ConfigField label={<>E-mail<span className="required-asterisk" aria-hidden="true">*</span></>} type="email" required
                value={newTeamUser.email} placeholder="email@dominio.com" onChange={(email) => setNewTeamUser((current) => ({ ...current, email }))} />
              <div className={configFieldStyle}>
                <span>Setores vinculados</span>
                <MultiSelectDropdown
                  label="Setores vinculados"
                  placeholder={teamSectorOptions.length ? "Selecione os setores" : "Nenhum setor ativo"}
                  emptyText="Nenhum setor ativo"
                  items={teamSectorOptions}
                  selectedIds={newTeamUser.sectorIds}
                  onChange={(sectorIds) => setNewTeamUser((current) => ({ ...current, sectorIds }))}
                  disableWhenEmpty
                />
              </div>
              <ConfigSelectField label="Grupo de permissão" value={newTeamUser.permissionGroupId || ""}
                options={[
                  { value: "", label: "Sem grupo" },
                  ...permissionGroups
                    .filter((group) => group.active !== false)
                    .filter((group) => !newTeamUser.municipalityId || !getItemMunicipalityId(group) || getItemMunicipalityId(group) === newTeamUser.municipalityId)
                    .map((group) => ({ value: group.id, label: group.name })),
                ]}
                onChange={(permissionGroupId) => setNewTeamUser((current) => ({ ...current, permissionGroupId }))} />
              <div className="config-user-field-pair">
                <ConfigField label="Cargo" value={newTeamUser.cargo} placeholder="Ex: Veterinário, Coordenador..."
                  onChange={(cargo) => setNewTeamUser((current) => ({ ...current, cargo }))} />
                <div className="tw:grid tw:min-w-0 tw:gap-1.5">
                  <ConfigField label="CRMV" value={newTeamUser.professionalRegistry ?? ""} placeholder="CRMV-SC 12345"
                    maxLength={40} disabled={newTeamUser.professionalRegistry === undefined}
                    aria-describedby={registryLoadError ? "config-user-registry-error" : undefined}
                    onChange={(professionalRegistry) => setNewTeamUser((current) => ({ ...current, professionalRegistry }))} />
                  {registryLoadError && <p id="config-user-registry-error" role="alert" className="form-error">{registryLoadError}</p>}
                </div>
              </div>
              <ConfigField
                label={<>Senha de login{!editingTeamUserId && <span className="required-asterisk" aria-hidden="true">*</span>}</>}
                type="password"
                required={!editingTeamUserId}
                autoComplete="new-password"
                value={newTeamUser.senha}
                placeholder={editingTeamUserId ? "Preencha apenas se quiser alterar" : "Senha inicial"}
                onChange={(value) => setNewTeamUser((c) => ({ ...c, senha: value }))}
              />
              {userSaveError && <p className="form-error-msg" role="alert">{userSaveError}</p>}
            </div>
            <footer className="config-management-footer">
              <Button variant="custom" className={managementSubmitStyle} type="submit" disabled={savingTeamUser || !newTeamUser.name.trim() || !newTeamUser.email.trim() || (!editingTeamUserId && (!newTeamUser.municipalityId || !newTeamUser.senha))}>
                {savingTeamUser ? "Salvando..." : editingTeamUserId ? "Salvar" : "Criar usuário"}
              </Button>
            </footer>
          </Card>
        </ConfigDialogBackdrop>
      )}

      {configTab === SettingsScreen.MEDICATIONS && (
        configMunicipalityScopeId
          ? <MedicationSettings key={configMunicipalityScopeId} municipalityId={configMunicipalityScopeId} />
          : <Card className="config-panel wide"><EmptyState title="Selecione um município" text="Escolha o município no topo da página para configurar os medicamentos." /></Card>
      )}

      {configArea === WorkspaceConfig.ATTENDANCE && (
        configMunicipalityScopeId
          ? <AttendanceSettingsView key={configMunicipalityScopeId} municipalityId={configMunicipalityScopeId}
              screen={configTab} onLockChange={onAttendanceLockChange}
              onOpenMessages={onOpenAttendanceMessages} />
          : (
            <Card className="config-panel wide">
              <EmptyState title="Selecione um município" text="Escolha o município no topo da página para configurar a central de atendimento." />
            </Card>
          )
      )}

      {configTab === SettingsScreen.WHATSAPP && (
        <WhatsappIntegrationTab key={configMunicipalityScopeId} municipalityId={configMunicipalityScopeId} readOnly={!canUseIntegration(Boolean(canUseConfigPermissions), configCurrentPermissionGroup, IntegrationConfigItem.WHATSAPP, canManageAiSettings(currentUser?.role))} master={isMasterRole(currentUser?.role)} />
      )}

      {configTab === SettingsScreen.DOCUMENT_TYPES && (
        <Card className="config-panel wide">
          <ConfigSectionHeader title="Tipos de documentos" createLabel="Criar documento" onCreate={() => openDocumentModal()}>
            <ConfigStatusFilter
              value={configStatusFilter}
              onChange={setConfigStatusFilter}
              activeCount={documentTypes.filter((item) => item.active !== false).length}
              inactiveCount={documentTypes.filter((item) => item.active === false).length}
            />
          </ConfigSectionHeader>
          <div className="config-editor-grid">
            {filteredDocumentTypes.length === 0 && (
              <EmptyState title="Nenhum documento cadastrado" text="Crie documentos para vincular aos tipos de solicitação." />
            )}
            {filteredDocumentTypes.map((document, index) => (
              <ConfigRow key={document.id} onClick={() => openDocumentModal(document)}>
                <span className="config-list-index">{index + 1}</span>
                <span className="config-list-main">
                  <strong>{document.name || "Documento sem nome"}</strong>
                  <span>
                    {document.required === false ? "Opcional" : "Obrigatório"}
                    {document.analysisRules?.expectedDocument ? ` · ${document.analysisRules.expectedDocument}` : ""}
                    {document.analysisRules?.requiredCriteria?.length ? " · Critérios configurados" : ""}
                  </span>
                </span>
                <small className={document.active === false ? "schedule-status inactive" : "schedule-status active"}>
                  {document.active === false ? "Inativo" : "Ativo"}
                </small>
              </ConfigRow>
            ))}
          </div>
        </Card>
      )}

      {configModal === "municipality" && (
        <ConfigDialogBackdrop>
          <Card
            as="form"
            className="config-modal compact config-environment-modal"
            role="dialog"
            aria-modal="true"
            aria-label={editingMunicipalityId ? "Editar município" : "Cadastrar município"}
            onSubmit={async (event) => {
              event.preventDefault();
              await saveMunicipality();
            }}
          >
            <ModalHeader
              title={editingMunicipalityId ? "Editar município" : "Cadastrar município"}
              onClose={() => {
                setConfigModal(null);
                setEditingMunicipalityId(null);
                setMunicipalitySaveStatus("");
                setNewMunicipality(emptyMunicipalityForm);
              }}
            />
            {isGlobalRole(currentUser?.role) && (
              <div className="config-modal-options">
                <ConfigActiveToggle
                  checked={newMunicipality.active !== false}
                  onChange={(checked) => setNewMunicipality((current) => ({ ...current, active: checked }))}
                />
              </div>
            )}
            <MunicipalityAddressFields form={newMunicipality} setForm={setNewMunicipality} canEditCity={isGlobalRole(currentUser?.role)} />

            <ConfigField
              label="Nome do órgão / secretaria"
              value={newMunicipality.departmentName}
              placeholder="Ex: Secretaria de Meio Ambiente"
              onChange={(value) => setNewMunicipality((current) => ({ ...current, departmentName: value }))}
            />
            <div className="modal-form-grid">
              <ConfigField label="Contato" type="tel" value={newMunicipality.contact} placeholder="(00) 00000-0000" onChange={(value) => setNewMunicipality((current) => ({ ...current, contact: formatPhone(value) }))} />
              <ConfigField label="Email" type="email" value={newMunicipality.email} placeholder="contato@municipio.gov.br" onChange={(value) => setNewMunicipality((current) => ({ ...current, email: value }))} />
            </div>
            <div className="modal-form-grid">
              <MunicipalityImageField
                label="Brasão do município"
                value={newMunicipality.brasao}
                onChange={(brasao) => setNewMunicipality((current) => ({ ...current, brasao }))}
              />
              <MunicipalityImageField
                label="Logo do órgão"
                value={newMunicipality.departmentLogo}
                onChange={(departmentLogo) => setNewMunicipality((current) => ({ ...current, departmentLogo }))}
              />
            </div>

            {municipalitySaveStatus && (
              <p className={municipalitySaveFailed ? "form-error" : "helper-text"} role={municipalitySaveFailed ? "alert" : "status"}>
                {municipalitySaveStatus}
              </p>
            )}
            <div className="form-actions">
              <Button type="submit" disabled={municipalitySaving || !newMunicipality.name.trim() || !newMunicipality.state.trim()}>
                {municipalitySaving ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          </Card>
        </ConfigDialogBackdrop>
      )}

      {configModal === "agenda" && (
        <ScheduleRuleDialog rule={editingScheduleRule} municipalities={municipalities} fixedMunicipalityId={configMunicipalityScopeId} neighborhoods={neighborhoods}
          onSaved={onScheduleRuleSaved} onClose={() => { setEditingScheduleRule(null); setConfigModal(null); }} />
      )}
      {configModal === "requestType" && (
        <ConfigDialogBackdrop>
          <form
            className="config-modal compact request-type-modal config-environment-modal"
            onSubmit={saveRequestType}
            role="dialog"
            aria-modal="true"
            aria-label={editingRequestTypeId ? "Editar tipo de solicitação" : "Criar tipo de solicitação"}
          >
            <ModalHeader
              title={editingRequestTypeId ? "Editar tipo de solicitação" : "Criar tipo de solicitação"}
              onClose={catalogSaving ? undefined : closeCatalogEditor}
            />
            <div className="config-modal-options">
              <ConfigActiveToggle
                checked={newRequestType.active !== false}
                onChange={(checked) => setNewRequestType((current) => ({ ...current, active: checked }))}
              />
              <ConfigActiveToggle
                checked={!!newRequestType.charged}
                onChange={(charged) => setNewRequestType((current) => ({ ...current, charged, fee: charged ? current.billingAmount || "" : "Gratuito" }))}
                onText="Cobrar taxa"
                offText="Cobrar taxa"
              />
              <ConfigActiveToggle
                checked={!!newRequestType.overrideDailyLimit}
                onChange={(overrideDailyLimit) => setNewRequestType((current) => ({ ...current, overrideDailyLimit }))}
                onText="Sobrepor limite"
                offText="Sobrepor limite"
              />
            </div>
            <ConfigField label="Nome" value={newRequestType.name} placeholder="Ex: Castração" onChange={(value) => setNewRequestType((current) => ({ ...current, name: value }))} />
            {newRequestType.charged && (
              <div className="billing-grid">
                <ConfigField label="Descrição da taxa" value={newRequestType.billingDescription} placeholder="Ex: Taxa de castração" onChange={(value) => setNewRequestType((current) => ({ ...current, billingDescription: value }))} />
                <ConfigField label="Valor" value={newRequestType.billingAmount} placeholder="Ex: R$ 20,00" onChange={(value) => setNewRequestType((current) => ({ ...current, billingAmount: value, fee: value }))} />
                <ConfigField label="Vencimento do boleto" type="date" value={newRequestType.billingDueDate} onChange={(value) => setNewRequestType((current) => ({ ...current, billingDueDate: value }))} />
              </div>
            )}
            <DocumentButtonPicker
              documents={filterByMunicipalityScope(documentTypes, newRequestType.municipalityId || configMunicipalityScopeId)}
              selectedDocuments={newRequestType.documents || []}
              onToggle={(document) =>
                setNewRequestType((current) => {
                  const selectedDocuments = current.documents || [];
                  const exists = selectedDocuments.some((item) => item.id === document.id);
                  return { ...current, documents: exists ? selectedDocuments.filter((item) => item.id !== document.id) : [...selectedDocuments, document] };
                })
              }
            />
            <BreedChecklist
              breeds={breeds}
              species={speciesOptions}
              municipalityId={newRequestType.municipalityId || configMunicipalityScopeId}
              selectedIds={newRequestType.breedIds || []}
              onChange={(breedIds) => setNewRequestType((current) => ({ ...current, breedIds }))}
            />
            {catalogSaveError && <p className="form-error" role="alert">{catalogSaveError}</p>}
            <div className="form-actions">
              <Button type="submit" disabled={catalogSaving}>{catalogSaving ? "Salvando..." : "Salvar"}</Button>
            </div>
          </form>
        </ConfigDialogBackdrop>
      )}

      {configModal === "species" && (
        <ConfigDialogBackdrop>
          <form className="config-modal compact config-environment-modal" role="dialog" aria-modal="true" aria-label={editingSpeciesId ? "Editar espécie" : "Criar espécie"} onSubmit={saveSpecies}>
            <ModalHeader
              title={editingSpeciesId ? "Editar espécie" : "Criar espécie"}
              onClose={catalogSaving ? undefined : closeCatalogEditor}
            />
            <div className="config-modal-options">
              <ConfigActiveToggle
                checked={newSpecies.active !== false}
                onChange={(checked) => setNewSpecies((current) => ({ ...current, active: checked }))}
              />
            </div>
            <ConfigField label="Nome" value={newSpecies.name} onChange={(value) => setNewSpecies((current) => ({ ...current, name: value }))} />
            <div className="form-actions">
              {catalogSaveError && <p className="form-error" role="alert">{catalogSaveError}</p>}
              <Button type="submit" disabled={catalogSaving}>{catalogSaving ? "Salvando..." : "Salvar"}</Button>
            </div>
          </form>
        </ConfigDialogBackdrop>
      )}

      {configModal === "document" && (
        <ConfigDialogBackdrop>
          <form
            className="config-modal document-analysis-modal config-environment-modal"
            role="dialog"
            aria-modal="true"
            aria-label={editingDocumentId ? "Editar documento" : "Criar documento"}
            onSubmit={saveDocument}
          >
            <ModalHeader
              title={editingDocumentId ? "Editar documento" : "Criar documento"}
              onClose={catalogSaving ? undefined : closeCatalogEditor}
            />

            <div className="config-modal-options">
              <ConfigActiveToggle
                checked={newDocument.active !== false}
                onChange={(checked) => setNewDocument((current) => ({ ...current, active: checked }))}
              />
              <ConfigActiveToggle
                checked={newDocument.required !== false}
                onChange={(checked) => setNewDocument((current) => ({ ...current, required: checked }))}
                onText="Obrigatório"
                offText="Obrigatório"
              />
              <ConfigActiveToggle
                checked={newDocument.useAi !== false}
                onChange={(checked) => setNewDocument((current) => ({ ...current, useAi: checked }))}
                onText="Usar análise por IA"
                offText="Usar análise por IA"
              />
            </div>
            <div className="document-modal-body">
              {catalogSaveError && <p className="form-error" role="alert">{catalogSaveError}</p>}
              <Card as="section" className="document-modal-panel">
                <label className="field"><span>Abrangência para reaproveitamento</span><select value={newDocument.reuseScope} onChange={(event) => setNewDocument((current) => ({ ...current, reuseScope: event.target.value }))}><option value={DocumentReuseScope.REQUEST}>Somente esta solicitação</option><option value={DocumentReuseScope.TUTOR}>Tutor, entre seus pedidos</option><option value={DocumentReuseScope.ANIMAL}>Este animal, entre seus pedidos</option></select></label>
                <ConfigField
                  label="Prazo para reaproveitamento em dias (opcional)"
                  type="number"
                  min={1}
                  max={36525}
                  step={1}
                  value={newDocument.reuseValidityDays}
                  onChange={(value) => setNewDocument((current) => ({ ...current, reuseValidityDays: value }))}
                  placeholder="Sem prazo"
                />
                <small>Contado desde o envio original do arquivo. Vazio significa sem vencimento por idade; a conferência do conteúdo continua necessária.</small>
              </Card>
              <div className="document-identity-grid">
                <ConfigField label="Nome" value={newDocument.name} placeholder="Ex: Comprovante de residencia" onChange={(value) => setNewDocument((current) => ({ ...current, name: value }))} />
                <ConfigField
                  label="Sigla"
                  value={newDocument.expectedDocument}
                  placeholder="EX: CR"
                  onChange={(value) => setNewDocument((current) => ({ ...current, expectedDocument: value.toUpperCase() }))}
                />
              </div>

              <Card as="section" className="document-modal-panel document-modal-panel--criteria">
                <div className="document-section-heading">
                  <span><ListChecks size={15} /> Critérios de análise</span>
                  <small>Digite um critério por linha. As alterações são salvas junto com o botão Salvar deste documento.</small>
                </div>
                <DocumentCriteriaColumn
                  variant="required"
                  value={newRequiredCriterion}
                  onChange={setNewRequiredCriterion}
                  placeholder={"Ex: documento leg\u00edvel\nFoto do condutor vis\u00edvel"}
                />
                <DocumentCriteriaColumn
                  variant="rejection"
                  value={newRejectionCriterion}
                  onChange={setNewRejectionCriterion}
                  placeholder={"Ex: documento ileg\u00edvel\nRasura vis\u00edvel no documento"}
                />
              </Card>
              {newDocument.useAi !== false && (
                <Card as="section" className="document-modal-panel document-modal-panel--decision">
                  <div className="document-section-heading">
                    <span><ShieldCheck size={15} /> Decisão automática</span>
                  </div>
                  <DocumentConfidenceSlider
                    value={newDocument.minimumConfidence}
                    onChange={(value: number) => setNewDocument((current) => ({ ...current, minimumConfidence: value }))}
                  />
                </Card>
              )}
            </div>

            <div className="form-actions document-modal-actions">
              <Button type="submit" disabled={catalogSaving}>{catalogSaving ? "Salvando..." : "Salvar"}</Button>
            </div>
          </form>
        </ConfigDialogBackdrop>
      )}
    </section>
  );

}
