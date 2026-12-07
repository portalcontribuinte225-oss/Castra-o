import { Router } from "express";
import { WorkspaceAction, WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { auth, requireWorkspaceAction, requireWorkspaceMenu } from "../middleware/auth.js";
import { isGlobalUser, pickMunicipalityId } from "../tenant.js";
import { pool } from "../db/index.js";
import { findAdoptionVisit, listAdoptionVisits } from "../repositories/adoption-visits.js";
import { isUuid } from "../repositories/request-tracking.js";
import { scheduleDate } from "../../../shared/schedule-contract.js";
import { findAdoption } from "../repositories/adoptions.js";
import { httpError } from "../services/http-error.js";
import { bookAdoptionVisit } from "../services/adoption-visits.js";
import { adoptionInvitationDetails, sendAdoptionInvitation } from "../services/adoption-invitations.js";
import { scheduleAdoptionProcedure } from "../services/adoption-procedures.js";

export function adoptionVisitRoutes(requireOperator) {
  const router = Router();
  const scope = (req) => ({ municipalityId: req.operationalMunicipalityId, adoptionId: req.params.id });
  const route = (fallback, action) => async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.params.id && !isUuid(req.params.id)) return res.status(400).json({ error: "Identificador da adoção inválido." });
    try {
      await action(req, res);
    } catch (error) {
      res.status(error.status || 500).json({ error: error.status ? error.message : fallback });
    }
  };

  router.get("/visits", auth, requireWorkspaceMenu(WorkspaceMenu.SCHEDULE),
    route("Não foi possível carregar as visitas de adoção.", async (req, res) => {
      const municipalityId = pickMunicipalityId(req);
      if (municipalityId ? !isUuid(municipalityId) : !isGlobalUser(req.user)) throw httpError(400, "Selecione um município válido.");
      const from = scheduleDate(req.query.from);
      const to = scheduleDate(req.query.to);
      if (!from || !to || to < from || Date.parse(to) - Date.parse(from) > 366 * 86400000) {
        throw httpError(400, "Selecione um período de até um ano para consultar a agenda.");
      }
      res.json(await listAdoptionVisits(pool, { municipalityId, from, to }));
    }));

  router.post("/visit-invitation/read", route("Não foi possível consultar a visita.", async (req, res) => {
    res.json(await adoptionInvitationDetails(req.body?.token, false));
  }));
  router.post("/visit-invitation/confirm", route("Não foi possível confirmar a visita.", async (req, res) => {
    res.json(await adoptionInvitationDetails(req.body?.token, true));
  }));

  router.get("/:id/visit", auth, requireOperator, route("Não foi possível consultar a visita.", async (req, res) => {
    res.json(await findAdoptionVisit(pool, scope(req)));
  }));
  router.post("/:id/visit", auth, requireOperator, route("Não foi possível marcar a visita.", async (req, res) => {
    const booking = await bookAdoptionVisit({ ...scope(req), body: req.body || {}, actor: req.authUser || req.user });
    let visit = booking.visit;
    if (booking.created) {
      try {
        visit = await sendAdoptionInvitation({ ...scope(req), visitId: visit.id });
      } catch {
        visit = { ...visit, invitationError: "A visita foi marcada. Confira o envio do convite na ficha." };
      }
    }
    const adoption = await findAdoption({ adoptionId: req.params.id, municipalityId: req.operationalMunicipalityId });
    res.status(booking.created ? 201 : 200).json({ visit, adoption });
  }));
  router.post("/:id/visit/:visitId/invitation", auth, requireOperator, route("Não foi possível reenviar o convite.", async (req, res) => {
    if (!isUuid(req.params.visitId)) return res.status(400).json({ error: "Identificador da visita inválido." });
    res.json(await sendAdoptionInvitation({ ...scope(req), visitId: req.params.visitId }));
  }));
  router.post("/:id/procedure", auth, requireOperator, requireWorkspaceMenu(WorkspaceMenu.REQUESTS),
    requireWorkspaceAction(WorkspaceAction.MANAGE_REQUESTS), route("Não foi possível agendar o procedimento.", async (req, res) => {
      const result = await scheduleAdoptionProcedure({ ...scope(req), user: req.user, body: req.body || {} });
      res.status(result.created ? 201 : 200).json(result.request);
    }));
  return router;
}
