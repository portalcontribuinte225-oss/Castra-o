import { WaitAction } from "../../../shared/attendance-automation-contract.js";
import { Router } from "express";
import { sendFailure } from "./route-failure.js";
import { auth, requireInternalUser } from "../middleware/auth.js";
import { pickMunicipalityId } from "../tenant.js";
import { isUuid } from "../repositories/request-tracking.js";
import { canUseDesk, loadAttendanceActor } from "../services/whatsapp-attendance/attendance-access.js";
import { getAttendanceCard, getAttendanceDetails, listAttendanceMessages, listDesk } from "../services/whatsapp-attendance/attendance-queries.js";
import {
  waitAttendance, assignAttendance, closeAttendance, markAttendanceRead, reopenAttendance, tagAttendance, transferAttendance,
} from "../services/whatsapp-attendance/attendance-actions.js";
import {
  retryAttendanceMessage, sendAttendanceAttachment, sendAttendanceText, sendResumeTemplate,
} from "../services/whatsapp-attendance/attendance-messages.js";
import { loadAttendanceMedia } from "../services/whatsapp-attendance/attendance-media.js";

const router = Router();
router.use(auth, requireInternalUser);

// The desk of the municipality of the operation (the user's own; the global administration chooses it), for who may use it.
router.use(async (req, res, next) => {
  const municipalityId = pickMunicipalityId(req);
  if (!isUuid(String(municipalityId || ""))) return res.status(400).json({ error: "Selecione um município." });
  try {
    const actor = await loadAttendanceActor(req.user, municipalityId);
    if (!canUseDesk(actor)) return res.status(403).json({ error: "Você não tem acesso à central de atendimento." });
    req.attendanceActor = actor;
    res.set("Cache-Control", "no-store");
    next();
  } catch (error) {
    sendFailure(res, error, "Não foi possível verificar o acesso à central.");
  }
});

function endpoint(handler, fallback) {
  return async (req, res) => {
    try {
      await handler(req, res, req.attendanceActor);
    } catch (error) {
      sendFailure(res, error, fallback);
    }
  };
}

router.get("/", endpoint(async (req, res, actor) => {
  res.json(await listDesk(actor, req.query));
}, "Não foi possível carregar os atendimentos."));

router.get("/messages/:messageId/media", endpoint(async (req, res, actor) => {
  const file = await loadAttendanceMedia(actor, req.params.messageId);
  res.set({
    "Content-Type": file.contentType,
    "Content-Disposition": file.disposition,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; media-src 'self'",
  }).send(file.buffer);
}, "Não foi possível abrir o arquivo."));

router.get("/:id", endpoint(async (req, res, actor) => {
  res.json(await getAttendanceDetails(actor, req.params.id));
}, "Não foi possível carregar o atendimento."));

router.get("/:id/messages", endpoint(async (req, res, actor) => {
  res.json(await listAttendanceMessages(actor, req.params.id, req.query));
}, "Não foi possível carregar as mensagens."));

// The card as the person sees it now; an attendance that left their view (transferred to another sector, for example) is only
// reported as no longer visible.
async function cardAfterAction(actor, id) {
  try {
    return await getAttendanceCard(actor, id);
  } catch (error) {
    if (error?.status === 404) return { id, visible: false };
    throw error;
  }
}

// Each action answers the card as it is now, so the queue shows the new sector, person and situation at once.
const ACTIONS = Object.freeze({
  ...Object.fromEntries(Object.values(WaitAction).map((action) => [
    action, (actor, id, options, body) => waitAttendance(actor, id, action, body.cycleId, options),
  ])),
  read: markAttendanceRead,
  assign: assignAttendance,
  close: closeAttendance,
  reopen: reopenAttendance,
  transfer: (actor, id, options, body) => transferAttendance(actor, id, body, options),
  tags: (actor, id, options, body) => tagAttendance(actor, id, body, options),
});

for (const [name, action] of Object.entries(ACTIONS)) {
  router.post(`/:id/${name}`, endpoint(async (req, res, actor) => {
    const result = await action(actor, req.params.id, {}, req.body || {});
    res.json({
      card: await cardAfterAction(actor, req.params.id),
      ...(name === "close" ? { closeNotice: result } : {}),
    });
  }, "Não foi possível concluir a ação."));
}

router.post("/:id/messages", endpoint(async (req, res, actor) => {
  const body = req.body || {};
  const message = body.attachment
    ? await sendAttendanceAttachment(actor, req.params.id, { ...body.attachment, caption: body.text })
    : await sendAttendanceText(actor, req.params.id, body);
  res.status(201).json(message);
}, "Não foi possível enviar a mensagem."));

router.post("/:id/messages/:messageId/retry", endpoint(async (req, res, actor) => {
  res.json(await retryAttendanceMessage(actor, req.params.id, req.params.messageId));
}, "Não foi possível enviar a mensagem de novo."));

router.post("/:id/resume-template", endpoint(async (req, res, actor) => {
  res.status(201).json(await sendResumeTemplate(actor, req.params.id));
}, "Não foi possível enviar o modelo."));

export default router;
