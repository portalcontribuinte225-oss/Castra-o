import { randomUUID } from "node:crypto";
import { Router } from "express";
import { createAccessRequest } from "../services/access-request-creation.js";
import { reviewAccessRequest } from "../services/access-request-review.js";
import { findAccessRequest, listAccessRequests, pageAccessRequests } from "../repositories/access-requests.js";
import { isUuid } from "../repositories/request-tracking.js";
import { auth, requireRole, requireWorkspaceMenu } from "../middleware/auth.js";
import { WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { DEFAULT_LIST_PAGE_SIZE, LIST_PAGE_SIZES } from "../../../shared/list-page-contract.js";
import { isGlobalUser } from "../tenant.js";
import { AccessRequestStatus, AccessRequesterDetails } from "../../../shared/access-request-contract.js";
import { httpError } from "../services/http-error.js";

const router = Router();
const internalOnly = [auth, requireRole("admin_municipal", "analista", "servidor_publico"), requireWorkspaceMenu(WorkspaceMenu.ACCREDITATION)];

function accessRequestView(row) {
  const { id, protocol, status, email, phone, cep, address, neighborhood, city, state, history, requester_type: requesterType,
    organization_name: organizationName, organization_cnpj: organizationCnpj, responsible_name: responsibleName, responsible_cpf: responsibleCpf,
    address_number: addressNumber, municipality_id: municipalityId, assigned_sector: assignedSector, assigned_sector_id: assignedSectorId,
    review_note: reviewNote, created_at: createdAt, reviewed_at: reviewedAt, reviewer_name: reviewerName,
    created_user_id: createdUserId, created_user_name: createdUserName, created_user_email: createdUserEmail } = row;
  return { id, protocol, status, requesterType, requesterLabel: AccessRequesterDetails[requesterType]?.label, organizationName, organizationCnpj,
    responsibleName, responsibleCpf, email, phone, cep, address, addressNumber, neighborhood, city, state, municipalityId,
    assignedSector, assignedSectorId, reviewNote, history, createdAt, reviewedAt, reviewerName, createdUserId, createdUserName, createdUserEmail };
}

function accessMunicipality(req) {
  const global = isGlobalUser(req.user);
  const value = global ? req.query.municipalityId : req.user.municipalityId;
  if ((!global && !value) || (value !== undefined && !isUuid(value))) throw httpError(400, "Selecione um município válido.");
  return value || null;
}

function filtersOf(value, allowed) {
  const values = value === undefined ? [] : [value].flat();
  if (values.length > 50 || values.some((item) => typeof item !== "string" || !item.trim() || item.length > 160 || (allowed && !allowed.includes(item)))) {
    throw httpError(400, "Revise os filtros dos credenciamentos.");
  }
  return [...new Set(values)];
}

function endpoint(action) {
  return async (req, res) => {
    try {
      const { status = 200, data } = await action(req);
      res.set("Cache-Control", "no-store").status(status).json(data);
    } catch (error) {
      if (error.status) return res.set("Cache-Control", "no-store").status(error.status).json({ error: error.message, ...(error.field && { field: error.field }) });
      const correlationId = randomUUID();
      console.error("Accreditation request failed", { correlationId, method: req.method, code: error.code || error.name });
      res.set("Cache-Control", "no-store").status(500).json({ error: "Não foi possível concluir agora. Tente novamente em instantes.", correlationId });
    }
  };
}

router.get("/", ...internalOnly, endpoint(async (req) => ({ data: (await listAccessRequests(accessMunicipality(req))).map(accessRequestView) })));
router.get("/page", ...internalOnly, endpoint(async (req) => {
  const { search = "", page: rawPage = "1", pageSize: rawSize = String(DEFAULT_LIST_PAGE_SIZE), status, type, sector } = req.query;
  if (typeof search !== "string" || search.length > 160) throw httpError(400, "Revise o termo de busca.");
  const page = typeof rawPage === "string" && /^\d+$/.test(rawPage) ? Number(rawPage) : NaN;
  const pageSize = typeof rawSize === "string" && /^\d+$/.test(rawSize) ? Number(rawSize) : NaN;
  if (!Number.isSafeInteger(page) || page < 1 || page > 2147483647 || !LIST_PAGE_SIZES.includes(pageSize)) throw httpError(400, "Revise a página dos credenciamentos.");
  const result = await pageAccessRequests({ page, pageSize, query: search.trim(), municipalityId: accessMunicipality(req),
    status: filtersOf(status, Object.values(AccessRequestStatus)), type: filtersOf(type, Object.keys(AccessRequesterDetails)), sector: filtersOf(sector) });
  return { data: { ...result, items: result.items.map(accessRequestView) } };
}));

router.get("/:id", ...internalOnly, endpoint(async (req) => {
  if (!isUuid(req.params.id)) throw httpError(404, "Credenciamento não encontrado.");
  const item = await findAccessRequest(req.params.id, accessMunicipality(req));
  if (!item) throw httpError(404, "Credenciamento não encontrado.");
  return { data: accessRequestView(item) };
}));

router.post("/", endpoint(async (req) => ({ status: 201, data: await createAccessRequest(req.body || {}) })));

router.patch("/:id/review", ...internalOnly, endpoint(async (req) => {
  if (!isUuid(req.params.id)) throw httpError(404, "Credenciamento não encontrado.");
  const item = await reviewAccessRequest({ actor: req.user, id: req.params.id, body: req.body || {} });
  return { data: accessRequestView(item) };
}));

export default router;
