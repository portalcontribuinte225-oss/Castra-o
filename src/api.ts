import { PERMISSION_GROUPS_CONFIG_KEY } from "../shared/config-keys.js";
import { AuthAudience, AuthErrorCode } from "../shared/auth-contract.js";
import { readSubmittedRequest } from "./features/tutor-access/submission-envelope";
import type { AuthChallenge, AuthRequestOptions, RecoveryContext, SessionUser, TutorProfile, TutorProfileChanges } from "./features/tutor-access/auth-types";
import type { PreviousAnimalCandidate, ReusedDocumentReference } from "./features/registered-animals/registered-animal-types";
import type { AnimalDeathPayload, AnimalHistory, AnimalHistoryPage, AnimalTransferPayload, ClinicalAnimalFilters, ClinicalAnimalList, CreatedAnimalRequest } from "./features/animal-services/animal-service-types";
import type { AccessChannel, AccessSession, AccessStartBody, PublicRequestStatus } from "./features/request-access/access-types";
import type { MessageQuotaInput, MessageQuotaStatus } from "./features/message-contract/message-contract-types";
import type { WhatsappFlowCheck, WhatsappTemplateList } from "./features/whatsapp-integration/whatsapp-integration-types";
import type { EmailSettings } from "./features/email/email-integration-types";
import type { OpenStaffNotification, StaffNotificationPage } from "./features/staff-notifications/staff-notification-types";
import type {
  AttendanceAction, AttendanceActionResult, AttendanceAttachment, AttendanceDetails, AttendanceMessage, DeskPage, MessagePage,
} from "./features/whatsapp-attendance/attendance-types";
import type { AttendanceMenuOption, AttendanceMenuData, AttendanceSettings, AutomationSettings, SectionChange } from "./features/attendance-settings/attendance-settings-types";
import type { Medication, MedicationCatalog, MedicationInput } from "./features/medication-settings/medication-types";
import type { QuickOptions } from "./features/quick-attendance/quick-attendance-model";
import type { SavedAttendanceVisit } from "./features/quick-attendance/quick-attendance-prescription";
import type { ProcessHistoryEvent } from "./features/process-modal/process-history";
import type { RequestDocumentStage } from "../shared/document-reuse-contract.js";
import type { AnyRecord } from "./types";
import type { AdoptionScheduleSelection, AdoptionVisit, PublicAdoptionVisit } from "./features/adoption/adoption-visit-data";
import type { DashboardAdoption, DashboardAdoptionRequest } from "./features/dashboard/dashboard-adoption-data";

const BASE = import.meta.env.VITE_API_URL || "/api";
const ATTENDANCES_PATH = "/whatsapp/attendances";
const TUTOR_PROFILE_PATH = "/auth/tutor/profile";

export interface DocumentReplacementResult {
  document: AnyRecord;
  documentStage: typeof RequestDocumentStage[keyof typeof RequestDocumentStage] | null;
  updated_at: string;
}

export interface PublicHomeMetrics {
  adoptedCount: number;
  completedProcedureCount: number;
}
let sessionMutationVersion = 0;
let renewingUserSession: { token: string } | null = null;

export const SESSION_INVALID_EVENT = "castragestao:session-invalid";

export class ApiError extends Error {
  status: number;
  code: string;
  retryAfter: number;
  details?: unknown;
  constructor(message: string, status: number, code = "", retryAfter = 0, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
    this.details = details;
  }
}

export function apiErrorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError && error.message ? error.message : fallback;
}

export function isInvalidSession(error: unknown) {
  return error instanceof ApiError && error.status === 401 && (error.code === AuthErrorCode.SESSION_INVALID
    // Accept the backend's previous responses while the two builds are being updated.
    || error.message === "Sessão inválida ou expirada." || error.message === "Sessão expirada.");
}

// A page opened by a shared adoption link ignores the session saved in the browser until someone signs in on it; the
// saved session stays for the other tabs and the next visit.
let ignoresSavedSession = false;

function getToken() {
  return ignoresSavedSession ? null : localStorage.getItem("castragestao:token");
}

// The session this page signs in with, which it uses from then on even when it was ignoring the saved one.
function saveToken(token: string) {
  ignoresSavedSession = false;
  localStorage.setItem("castragestao:token", token);
}

function headers(json = true, bearerToken?: string) {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  const token = bearerToken ?? getToken();
  if (token) h["Authorization"] = `Bearer ${token}`;
  return h;
}

async function request(method: string, path: string, body?: unknown, responseType: "json" | "blob" = "json", options?: AuthRequestOptions) {
  const requestToken = getToken();
  const requestSessionVersion = sessionMutationVersion;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: headers(true, options?.bearerToken),
    body: body ? JSON.stringify(body) : undefined,
    ...(options?.signal ? { signal: options.signal } : {}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    const failure = new ApiError(err?.error || res.statusText, res.status, err?.code || "", Number(err?.retryAfter || res.headers.get("Retry-After")) || 0,
      err?.field ? { field: err.field } : err?.details);
    if (isInvalidSession(failure) && (err?.error || err?.code === AuthErrorCode.SESSION_INVALID)
      && !options?.bearerToken && path !== "/auth/login" && requestToken && requestToken === getToken()
      && (path === "/auth/users" || (path === TUTOR_PROFILE_PATH && method === "PATCH") || requestToken !== renewingUserSession?.token)
      && requestSessionVersion === sessionMutationVersion && !options?.signal?.aborted && options?.isCurrent?.() !== false
      && typeof window !== "undefined") {
      window.dispatchEvent(new Event(SESSION_INVALID_EVENT));
    }
    throw failure;
  }
  if (res.status === 204) return null;
  if (responseType === "blob") return res.blob();
  return res.json();
}

async function requestAccountUpdate(method: "PUT" | "PATCH", path: string, body: unknown, renewSession: boolean, options?: AuthRequestOptions) {
  const token = getToken();
  const version = sessionMutationVersion;
  const renewal = renewSession && token ? { token } : null;
  if (renewal) renewingUserSession = renewal;
  try {
    const data = await request(method, path, body, "json", options);
    if (token !== getToken() || version !== sessionMutationVersion || options?.signal?.aborted || options?.isCurrent?.() === false) {
      throw new DOMException("Operação encerrada.", "AbortError");
    }
    if (data.session?.token) {
      sessionMutationVersion += 1;
      saveToken(data.session.token);
    }
    return data;
  } finally {
    if (renewal === renewingUserSession) renewingUserSession = null;
  }
}

function animalHistoryPath(id: string, municipalityId: string, cursor = "") {
  return "/animals/" + encodeURIComponent(id) + "/history?" + new URLSearchParams({ municipalityId, cursor });
}

function medicationSettingsPath(municipalityId: string, id?: string) {
  const resource = id ? `/${encodeURIComponent(id)}` : "";
  return `/medication-settings${resource}?${new URLSearchParams({ municipalityId })}`;
}

function scopedPath(path: string, municipalityId: string) {
  return municipalityId ? `${path}?${new URLSearchParams({ municipalityId })}` : path;
}

export const api = {
  getDashboardAdoption: (query: DashboardAdoptionRequest, signal: AbortSignal): Promise<DashboardAdoption> => {
    const search = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => { if (value) search.set(key, value); });
    return request("GET", `/dashboard/adoption?${search}`, undefined, "json", { signal });
  },
  async getQuickAttendanceOptions(municipalityId: string, signal: AbortSignal): Promise<QuickOptions> {
    return request("GET", `/requests/quick-attendance/options?${new URLSearchParams({ municipalityId })}`, undefined, "json", { signal });
  },
  async getAttendancePrescriptionVisits(municipalityId: string, date: string): Promise<SavedAttendanceVisit[]> {
    return request("GET", `/requests/quick-attendance/prescriptions?${new URLSearchParams({ municipalityId, date })}`);
  },
  async getMedicationCatalog(municipalityId: string, signal: AbortSignal): Promise<MedicationCatalog> {
    return request("GET", medicationSettingsPath(municipalityId), undefined, "json", { signal });
  },
  async saveMedication(municipalityId: string, id: string, input: MedicationInput, signal: AbortSignal): Promise<Medication> {
    return request("PUT", medicationSettingsPath(municipalityId, id), input, "json", { signal });
  },
  async login(identifier: string, password: string, audience: string = AuthAudience.STAFF, municipalityId = "", options?: AuthRequestOptions) {
    const version = ++sessionMutationVersion;
    const data = await request("POST", "/auth/login", { identifier, password, audience, municipalityId }, "json", options);
    if (version !== sessionMutationVersion || options?.signal?.aborted || options?.isCurrent?.() === false) throw new DOMException("Operação encerrada.", "AbortError");
    saveToken(data.token);
    return data.user;
  },
  startAccreditedAccess: (municipalityId: string, email: string, options?: AuthRequestOptions): Promise<AuthChallenge> =>
    request("POST", "/auth/accredited-first-access", { municipalityId, email }, "json", options),
  async finishAccreditedAccess(body: { municipalityId: string; challengeId: string; code: string; password: string }, options?: AuthRequestOptions): Promise<SessionUser> {
    const version = ++sessionMutationVersion;
    const { token, user } = await request("POST", "/auth/accredited-first-access/confirm", body, "json", options);
    if (version !== sessionMutationVersion || options?.signal?.aborted || options?.isCurrent?.() === false) throw new DOMException("Operação encerrada.", "AbortError");
    if (!token || !user?.id) throw new ApiError("Resposta de autenticação indisponível.", 502);
    saveToken(token);
    return user;
  },
  hasToken: () => Boolean(getToken()),
  ignoreSavedSession() {
    ignoresSavedSession = true;
  },
  async getSession(options?: Pick<AuthRequestOptions, "signal">): Promise<{ user: SessionUser }> {
    const token = getToken();
    const version = sessionMutationVersion;
    const session = await request("GET", "/auth/me", undefined, "json", options);
    if (token !== getToken() || version !== sessionMutationVersion || options?.signal?.aborted) {
      throw new DOMException("Operação encerrada.", "AbortError");
    }
    const user = session?.user;
    if (typeof user?.id !== "string" || !user.id || typeof user.role !== "string" || !user.role || typeof user.mustChangePassword !== "boolean") {
      throw new ApiError("Resposta de autenticação indisponível.", 502);
    }
    return { user };
  },
  async changePassword(body: { currentPassword: string; password: string }, options?: AuthRequestOptions) {
    const version = ++sessionMutationVersion;
    const data = await request("POST", "/auth/change-password", body, "json", options);
    if (version !== sessionMutationVersion || options?.signal?.aborted || options?.isCurrent?.() === false) throw new DOMException("Operação encerrada.", "AbortError");
    saveToken(data.token);
    return data.user;
  },
  getRecoveryOptions: (body: RecoveryContext & { identifier: string }, options?: AuthRequestOptions) => request("POST", "/auth/recovery-options", body, "json", options),
  forgotPassword: (body: RecoveryContext & { recoveryToken: string; optionId: string }, options?: AuthRequestOptions) => request("POST", "/auth/forgot-password", body, "json", options),
  async resetPassword(body: RecoveryContext & { challengeId: string; code: string; password: string }, options?: AuthRequestOptions) {
    const version = sessionMutationVersion;
    const data = await request("POST", "/auth/reset-password", body, "json", options);
    if (version !== sessionMutationVersion || options?.signal?.aborted || options?.isCurrent?.() === false) throw new DOMException("Operação encerrada.", "AbortError");
    api.logout();
    return data;
  },
  getTutorProfile: (options?: AuthRequestOptions): Promise<{ profile: TutorProfile }> => request("GET", TUTOR_PROFILE_PATH, undefined, "json", options),
  updateTutorProfile: (body: TutorProfileChanges & { version: number }, options?: AuthRequestOptions): Promise<{
    profile: TutorProfile; session?: { token: string; user: SessionUser };
  }> => requestAccountUpdate("PATCH", TUTOR_PROFILE_PATH, body, Boolean(body.password), options),
  getRequestTutor: (requestId: string, municipalityId = "") => request("GET", `/auth/request-tutor/${encodeURIComponent(requestId)}${municipalityId ? `?municipalityId=${encodeURIComponent(municipalityId)}` : ""}`),
  updateRequestTutor: (requestId: string, body: Record<string, string | number>, municipalityId = "") => request("PUT", `/auth/request-tutor/${encodeURIComponent(requestId)}`, municipalityId ? { ...body, municipalityId } : body),
  upsertAuthUser: (body, ownAccount = false) => requestAccountUpdate("PUT", "/auth/users", body, ownAccount),
  getAuthUserRegistry: (id: string, signal?: AbortSignal): Promise<{ professionalRegistry: string }> =>
    request("GET", "/auth/users/" + encodeURIComponent(id) + "/professional-registry", undefined, "json", { signal }),
  logout() {
    sessionMutationVersion += 1;
    localStorage.removeItem("castragestao:token");
  },

  getRequests: () => request("GET", "/requests"),
  getRequestSummaries: (municipalityId = "", signal?: AbortSignal) => request("GET",
    `/requests?view=summary${municipalityId ? `&municipalityId=${encodeURIComponent(municipalityId)}` : ""}`, undefined, "json", { signal }),
  getRequest: (id: string, signal?: AbortSignal, municipalityId = "") => request("GET", scopedPath(`/requests/${encodeURIComponent(id)}`, municipalityId), undefined, "json", { signal }),
  getRequestHistory(id: string, signal: AbortSignal, municipalityId = ""): Promise<{ events: ProcessHistoryEvent[] }> {
    return request("GET", scopedPath(`/requests/${encodeURIComponent(id)}/history`, municipalityId), undefined, "json", { signal });
  },
  listStaffNotifications(municipalityId: string, cursor = "", options?: AuthRequestOptions): Promise<StaffNotificationPage> {
    const params = new URLSearchParams();
    if (municipalityId) params.set("municipalityId", municipalityId);
    if (cursor) params.set("cursor", cursor);
    const query = params.toString();
    return request("GET", query ? `/notifications?${query}` : "/notifications", undefined, "json", options);
  },
  markAllStaffNotificationsRead(throughId: string, municipalityId: string, options?: AuthRequestOptions): Promise<{ unreadCount: number }> {
    return request("POST", scopedPath("/notifications/read-all", municipalityId), { throughId }, "json", options);
  },
  openStaffNotification(id: string, municipalityId: string, options?: AuthRequestOptions): Promise<OpenStaffNotification> {
    const scope = municipalityId ? `?municipalityId=${encodeURIComponent(municipalityId)}` : "";
    return request("POST", `/notifications/${encodeURIComponent(id)}/read${scope}`, undefined, "json", options);
  },
  async createRequest(body) {
    return readSubmittedRequest(await request("POST", "/requests", body));
  },
  patchRequest: (id, patch, municipalityId = "") => request("PATCH", scopedPath(`/requests/${id}`, municipalityId), patch),
  replaceRequestDocument(id: string, attachmentId: string, upload: { fileName: string; dataUrl: string }): Promise<DocumentReplacementResult> {
    return request("POST", `/requests/${encodeURIComponent(id)}/documents/${encodeURIComponent(attachmentId)}/replacement`, upload);
  },
  runProcedureAction: (id, action, municipalityId = "") => request("POST", scopedPath(`/requests/${id}/procedures/action`, municipalityId), action),

  getMyAnimals: (query = "", cursor = "") => request("GET", `/animals/mine?query=${encodeURIComponent(query)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`),
  resolvePreviousAnimal: (reference: PreviousAnimalCandidate) => request("POST", "/animals/from-request", { sourceRequestId: reference.sourceRequestId, animalIndex: reference.animalIndex, fingerprint: reference.fingerprint }),
  getAnimalRequestContext: (id: string, requestTypeId = "") => request("GET", `/animals/${encodeURIComponent(id)}/request-context${requestTypeId ? `?requestTypeId=${encodeURIComponent(requestTypeId)}` : ""}`),
  getReusedDocumentContent: (animalId: string, reference: ReusedDocumentReference) => request("GET", `/animals/${encodeURIComponent(animalId)}/documents/${encodeURIComponent(reference.sourceRequestId)}/${encodeURIComponent(reference.attachmentId)}?hash=${encodeURIComponent(reference.hash)}`, undefined, "blob"),
  searchClinicalAnimals: (body: { municipalityId: string; query: string; filters: ClinicalAnimalFilters; page: number; pageSize: number }, signal?: AbortSignal): Promise<ClinicalAnimalList> =>
    request("POST", "/animals/search", body, "json", { signal }),
  getAnimalHistory: (id: string, municipalityId = "", signal?: AbortSignal): Promise<AnimalHistory> =>
    request("GET", animalHistoryPath(id, municipalityId), undefined, "json", { signal }),
  getAnimalHistoryPage: (id: string, cursor: string, municipalityId = ""): Promise<AnimalHistoryPage> =>
    request("GET", animalHistoryPath(id, municipalityId, cursor)),
  getAnimalHistoryDocument: (id: string, requestId: string, attachmentId: string, municipalityId = ""): Promise<Blob> =>
    request("GET", "/animals/" + encodeURIComponent(id) + "/history/documents/" + encodeURIComponent(requestId) + "/" + encodeURIComponent(attachmentId)
      + "?" + new URLSearchParams({ municipalityId }), undefined, "blob"),
  createAnimalDeathRequest: (animalId: string, body: AnimalDeathPayload): Promise<CreatedAnimalRequest> => request("POST", `/animals/${encodeURIComponent(animalId)}/death`, body),
  createAnimalTransferRequest: (animalId: string, body: AnimalTransferPayload): Promise<CreatedAnimalRequest> => request("POST", `/animals/${encodeURIComponent(animalId)}/transfer`, body),

  requestAccess: {
    // The channels that can carry the code in the municipality; they depend on its configuration only.
    channels: (municipalityId: string): Promise<{ channels: AccessChannel[] }> => request("GET", `/request-access/channels?municipalityId=${encodeURIComponent(municipalityId)}`),
    start: (body: AccessStartBody, options?: AuthRequestOptions): Promise<AuthChallenge> => request("POST", "/request-access/challenges", body, "json", options),
    confirm: (challengeId: string, body: { code: string; cpf: string }, options?: AuthRequestOptions): Promise<AccessSession> => request("POST", `/request-access/challenges/${encodeURIComponent(challengeId)}/confirm`, body, "json", options),
    status: (municipalityId: string, protocol: string, options?: AuthRequestOptions): Promise<PublicRequestStatus> => {
      const query = new URLSearchParams({ municipalityId, protocol });
      return request("GET", `/request-access/status?${query}`, undefined, "json", options);
    },
    // The tutor's account is born here and signs in at once, as a login does.
    async createPassword(token: string, password: string, options?: AuthRequestOptions): Promise<SessionUser> {
      const version = ++sessionMutationVersion;
      const data = await request("POST", "/request-access/password", { password }, "json", { ...options, bearerToken: token });
      if (version !== sessionMutationVersion || options?.signal?.aborted || options?.isCurrent?.() === false) throw new DOMException("Operação encerrada.", "AbortError");
      saveToken(data.token);
      return data.user;
    },
  },

  getAdoptions: (municipalityId = "", signal?: AbortSignal) => request(
    "GET", municipalityId ? `/adoptions?municipalityId=${encodeURIComponent(municipalityId)}` : "/adoptions", undefined, "json", { signal },
  ),
  getPublicAdoption: (id: string) => request("GET", `/adoptions/${encodeURIComponent(id)}/public`),
  getPublicAdoptions: (params: { municipalityId: string; species: string; page: number }, signal?: AbortSignal):
    Promise<{ items: AnyRecord[]; total: number; page: number; pageSize: number }> =>
    request("GET", `/adoptions/gallery?${new URLSearchParams({ ...params, page: String(params.page) })}`, undefined, "json", { signal }),
  getAdoptionGallerySettings: (municipalityId: string, signal?: AbortSignal): Promise<{ showInProgress: boolean }> =>
    request("GET", scopedPath("/adoptions/gallery-settings", municipalityId), undefined, "json", { signal }),
  updateAdoptionGallerySettings: (municipalityId: string, showInProgress: boolean): Promise<{ showInProgress: boolean }> =>
    request("PUT", scopedPath("/adoptions/gallery-settings", municipalityId), { showInProgress }),
  createAdoption: (body) => request("POST", "/adoptions", body),
  updateAdoption: (id, body, municipalityId = "") => request("PATCH", scopedPath(`/adoptions/${id}`, municipalityId), body),
  deleteAdoption: (id, municipalityId = "") => request("DELETE", scopedPath(`/adoptions/${id}`, municipalityId)),
  registerInterest: (id, body, municipalityId) => request("POST", `/adoptions/${id}/interest`, { ...body, municipalityId }),
  getInterests: (id: string, signal?: AbortSignal, municipalityId = "") => request("GET", scopedPath(`/adoptions/${id}/interests`, municipalityId), undefined, "json", { signal }),
  removeInterest: (id: string, interestId: string, municipalityId = "") => request("DELETE", scopedPath(`/adoptions/${id}/interest/${interestId}`, municipalityId)),
  getAdoptionVisit: (id: string, municipalityId: string, signal?: AbortSignal): Promise<AdoptionVisit | null> =>
    request("GET", scopedPath(`/adoptions/${id}/visit`, municipalityId), undefined, "json", { signal }),
  getAdoptionVisits: (municipalityId: string, from: string, to: string, signal?: AbortSignal): Promise<AdoptionVisit[]> =>
    request("GET", `/adoptions/visits?${new URLSearchParams({ municipalityId, from, to })}`, undefined, "json", { signal }),
  resendAdoptionInvitation: (id: string, visitId: string, municipalityId: string): Promise<AdoptionVisit> =>
    request("POST", scopedPath(`/adoptions/${id}/visit/${visitId}/invitation`, municipalityId)),
  getAdoptionInvitation: (token: string, signal?: AbortSignal): Promise<PublicAdoptionVisit> =>
    request("POST", "/adoptions/visit-invitation/read", { token }, "json", { signal }),
  confirmAdoptionInvitation: (token: string): Promise<PublicAdoptionVisit> =>
    request("POST", "/adoptions/visit-invitation/confirm", { token }),
  scheduleAdoptionProcedure: (id: string, body: AdoptionScheduleSelection & { requestTypeIds: string[] }, municipalityId: string): Promise<{ protocol: string }> =>
    request("POST", scopedPath(`/adoptions/${id}/procedure`, municipalityId), body),

  getAccessRequests: (municipalityId: string, signal: AbortSignal) => request("GET",
    municipalityId ? `/access-requests?${new URLSearchParams({ municipalityId })}` : "/access-requests", undefined, "json", { signal }),
  getAccessRequest: (id: string, municipalityId = "") => request("GET",
    `/access-requests/${encodeURIComponent(id)}${municipalityId ? `?${new URLSearchParams({ municipalityId })}` : ""}`),
  pageAccessRequests(input: { municipalityId: string; search: string; page: number; pageSize: number;
    filters: { status: string[]; type: string[]; sector: string[] } }, signal: AbortSignal): Promise<{
    items: AnyRecord[]; total: number; page: number; pageSize: number;
    counts: { dimension: "status" | "type" | "sector"; value: string; count: number }[];
  }> {
    const params = new URLSearchParams({ search: input.search, page: String(input.page), pageSize: String(input.pageSize) });
    if (input.municipalityId) params.set("municipalityId", input.municipalityId);
    Object.entries(input.filters).forEach(([key, values]) => values.forEach((value) => params.append(key, value)));
    return request("GET", `/access-requests/page?${params}`, undefined, "json", { signal });
  },
  createAccessRequest: (body): Promise<{ id: string; status: string; protocol: string }> => request("POST", "/access-requests", body),
  reviewAccessRequest: (id, body, municipalityId: string) => request("PATCH", scopedPath(`/access-requests/${id}/review`, municipalityId), body),

  getSchedule: (municipalityId = "", signal?: AbortSignal) => request(
    "GET", municipalityId ? `/schedule?municipalityId=${encodeURIComponent(municipalityId)}` : "/schedule", undefined, "json", { signal },
  ),
  getScheduleAvailability: (municipalityId: string, from: string, to: string, excludeRequestId = "") => request("GET",
    `/schedule/availability?${new URLSearchParams({ municipalityId, from, to, ...(excludeRequestId ? { excludeRequestId } : {}) })}`),
  getCampaignSchedule: (municipalityId: string, kind: string, signal: AbortSignal) => request("GET",
    `/schedule/availability?${new URLSearchParams({ municipalityId, kind })}`, undefined, "json", { signal }),
  saveScheduleRule: (rule: AnyRecord, editing: boolean): Promise<{ rule: AnyRecord; days: AnyRecord[] }> => request(
    editing ? "PUT" : "POST", editing ? `/schedule/rules/${encodeURIComponent(rule.id)}` : "/schedule/rules", rule,
  ),

  getConfig: (key, municipalityId = "", signal?: AbortSignal) => request(
    "GET", municipalityId ? `/config/${key}?municipalityId=${encodeURIComponent(municipalityId)}` : `/config/${key}`, undefined, "json", { signal },
  ),
  getEmailSettings: (municipalityId = ""): Promise<EmailSettings> => request("GET", municipalityId ? `/email/settings?municipalityId=${encodeURIComponent(municipalityId)}` : "/email/settings"),
  municipalityImageUrl: (municipalityId: string, image: "brasao" | "department-logo") =>
    `${BASE}/public/municipalities/${encodeURIComponent(municipalityId)}/${image}`,
  setEmailUseActive: (municipalityId: string, use: string, active: boolean): Promise<EmailSettings> => request("PUT", `/email/uses/active?municipalityId=${encodeURIComponent(municipalityId)}`, { use, active }),
  getSmsSettings: (municipalityId = ""): Promise<unknown> => request("GET", municipalityId ? `/sms/settings?municipalityId=${encodeURIComponent(municipalityId)}` : "/sms/settings"),
  getSmsAvailability: (municipalityId: string): Promise<{ active?: boolean } | null> => request("GET", `/sms/availability?municipalityId=${encodeURIComponent(municipalityId)}`),
  sendSmsTest: (municipalityId: string, phone: string) => request("POST", municipalityId ? `/sms/test-message?municipalityId=${encodeURIComponent(municipalityId)}` : "/sms/test-message", { phone }),
  setSmsUseActive: (municipalityId: string, use: string, active: boolean) => request("PUT", `/sms/uses/active?municipalityId=${encodeURIComponent(municipalityId)}`, { use, active }),
  setConfig: (key, value, municipalityId = "") => request(
    "PUT",
    municipalityId ? `/config/${key}?municipalityId=${encodeURIComponent(municipalityId)}` : `/config/${key}`,
    value,
  ),
  saveConfigCatalogItem: (key: string, id: string, municipalityId: string, item: AnyRecord, editing: boolean) => request(
    "PUT", `/config/${encodeURIComponent(key)}/items/${encodeURIComponent(id)}?municipalityId=${encodeURIComponent(municipalityId)}`,
    { item, editing },
  ),
  savePermissionGroup: (municipalityId: string, id: string, group: AnyRecord, create: boolean): Promise<{ value: AnyRecord[] }> => request(
    "PATCH", `/config/${PERMISSION_GROUPS_CONFIG_KEY}/${encodeURIComponent(id)}?municipalityId=${encodeURIComponent(municipalityId)}`, { group, create },
  ),

  getMunicipalities: (signal?: AbortSignal) => request("GET", "/municipalities", undefined, "json", { signal }),
  getPublicHomeMetrics: (municipalityId: string, signal: AbortSignal): Promise<PublicHomeMetrics> =>
    request("GET", `/municipalities/${encodeURIComponent(municipalityId)}/public-metrics`, undefined, "json", { signal }),
  getMunicipalitiesAdmin: () => request("GET", "/municipalities/admin"),
  createMunicipality: (body) => request("POST", "/municipalities", body),
  updateMunicipality: (id, body) => request("PATCH", `/municipalities/${id}`, body),

  validateDocument: (body: { documentId: string; requestTypeIds: string[]; municipalityId: string; file: { name: string; dataUrl: string } }) =>
    request("POST", "/ai/validate", body),

  getMessageQuota: (channel: string, municipalityId: string): Promise<MessageQuotaStatus | null> => request("GET", `/message-quota/${channel}?municipalityId=${encodeURIComponent(municipalityId)}`),
  saveMessageQuota: (channel: string, municipalityId: string, body: MessageQuotaInput): Promise<MessageQuotaStatus | null> => request("PUT", `/message-quota/${channel}?municipalityId=${encodeURIComponent(municipalityId)}`, body),
  sendWhatsappTest: (municipalityId: string, phone: string) => request("POST", "/whatsapp/test", { municipalityId, phone }),
  getWhatsappTemplates: (municipalityId: string): Promise<WhatsappTemplateList> => request("GET", `/whatsapp/templates?municipalityId=${encodeURIComponent(municipalityId)}`),
  syncWhatsappTemplates: (municipalityId: string): Promise<WhatsappTemplateList> => request("POST", "/whatsapp/templates/sync", { municipalityId }),
  setWhatsappTemplateActive: (municipalityId: string, body: { name: string; language: string; active: boolean }): Promise<WhatsappTemplateList> => request("PUT", "/whatsapp/templates/active", { ...body, municipalityId }),
  setWhatsappTemplateLink: (municipalityId: string, body: { name: string; language: string; use: string; fields: string[] }): Promise<WhatsappTemplateList> => request("PUT", "/whatsapp/templates/link", { ...body, municipalityId }),

  getChatCalendar: (municipalityId: string): Promise<{ eligible: boolean; enabled: boolean; id?: string }> =>
    request("GET", "/whatsapp/chat-calendar?municipalityId=" + encodeURIComponent(municipalityId)),
  setChatCalendar: (municipalityId: string, enabled: boolean): Promise<{ eligible: boolean; enabled: boolean; id?: string }> =>
    request("POST", "/whatsapp/chat-calendar", { municipalityId, enabled }),

  checkWhatsappFlow(municipalityId: string, flowId = ""): Promise<WhatsappFlowCheck> {
    const params = new URLSearchParams({ municipalityId, ...(flowId ? { flowId } : {}) });
    return request("GET", `/whatsapp/flow-check?${params}`);
  },
  publishWhatsappFlow: (municipalityId: string, flowId: string): Promise<WhatsappFlowCheck> =>
    request("POST", "/whatsapp/flow-check/publish", { municipalityId, flowId, confirm: true }),
  registerWhatsappFlowKey: (municipalityId: string, flowId = ""): Promise<WhatsappFlowCheck> => request("POST", "/whatsapp/flow-check/key", { municipalityId, flowId }),

  getAttendanceSettings(municipalityId: string): Promise<AttendanceSettings> {
    return request("GET", `/attendance-settings?municipalityId=${encodeURIComponent(municipalityId)}`);
  },
  saveAttendanceSection(municipalityId: string, change: SectionChange): Promise<AutomationSettings> {
    return request("PUT", `/attendance-settings/${change.section}?municipalityId=${encodeURIComponent(municipalityId)}`, change.data);
  },
  cancelWhatsappNotices(municipalityId: string, phone: string): Promise<{ cancelled: boolean }> {
    return request("POST", "/attendance-settings/notice-opt-out?municipalityId=" + encodeURIComponent(municipalityId), { phone });
  },
  saveAttendanceMenu(municipalityId: string, menu: AttendanceMenuOption[]): Promise<AttendanceMenuData> {
    return request("PUT", `/attendance-settings/menu?municipalityId=${encodeURIComponent(municipalityId)}`, { menu });
  },

  listWhatsappAttendances(municipalityId: string, query: Record<string, string>, options?: AuthRequestOptions): Promise<DeskPage> {
    const params = new URLSearchParams({ ...query, municipalityId });
    return request("GET", `${ATTENDANCES_PATH}?${params}`, undefined, "json", options);
  },
  getWhatsappAttendance(municipalityId: string, id: string, options?: AuthRequestOptions): Promise<AttendanceDetails> {
    return request("GET", `${ATTENDANCES_PATH}/${encodeURIComponent(id)}?municipalityId=${encodeURIComponent(municipalityId)}`, undefined, "json", options);
  },
  listWhatsappAttendanceMessages(municipalityId: string, id: string, before = "", options?: AuthRequestOptions): Promise<MessagePage> {
    const params = new URLSearchParams({ municipalityId, ...(before ? { before } : {}) });
    return request("GET", `${ATTENDANCES_PATH}/${encodeURIComponent(id)}/messages?${params}`, undefined, "json", options);
  },
  runWhatsappAttendanceAction(municipalityId: string, id: string, action: AttendanceAction, body: Record<string, unknown> = {}): Promise<AttendanceActionResult> {
    return request("POST", `${ATTENDANCES_PATH}/${encodeURIComponent(id)}/${action}?municipalityId=${encodeURIComponent(municipalityId)}`, body);
  },
  sendWhatsappAttendanceMessage(municipalityId: string, id: string, body: { text: string; attachment?: AttendanceAttachment }): Promise<AttendanceMessage> {
    return request("POST", `${ATTENDANCES_PATH}/${encodeURIComponent(id)}/messages?municipalityId=${encodeURIComponent(municipalityId)}`, body);
  },
  retryWhatsappAttendanceMessage(municipalityId: string, id: string, messageId: string): Promise<AttendanceMessage> {
    return request("POST", `${ATTENDANCES_PATH}/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}/retry?municipalityId=${encodeURIComponent(municipalityId)}`);
  },
  sendWhatsappAttendanceResumeTemplate(municipalityId: string, id: string): Promise<AttendanceMessage> {
    return request("POST", `${ATTENDANCES_PATH}/${encodeURIComponent(id)}/resume-template?municipalityId=${encodeURIComponent(municipalityId)}`);
  },
  getWhatsappAttendanceMedia(municipalityId: string, messageId: string, options?: AuthRequestOptions): Promise<Blob> {
    return request("GET", `${ATTENDANCES_PATH}/messages/${encodeURIComponent(messageId)}/media?municipalityId=${encodeURIComponent(municipalityId)}`, undefined, "blob", options);
  },
};
