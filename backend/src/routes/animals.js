import { Router } from "express";
import { pool } from "../db/index.js";
import { auth } from "../middleware/auth.js";
import { isInternalUser, pickMunicipalityId } from "../tenant.js";
import { mine, fromRequest, requestContext, documentContent, confirmMicrochip, animalEndpoint } from "../services/registered-animals/animal-handlers.js";
import { animalHistory, downloadHistoryDocument, searchClinicalAnimals } from "../services/registered-animals/animal-history-handlers.js";
import { fetchActiveTutor, fetchAnimalById, fetchAnimalByMicrochip, isUserAuthorizedForAnimal } from "../repositories/animal-service-records.js";
import { sendFailure } from "./route-failure.js";
import { buildAnimalServiceHistory } from "../services/registered-animals/animal-service-history.js";
import { createAnimalDeathRequest, createTutorTransferRequest } from "../services/registered-animals/animal-service-requests.js";
import { normalizeChip, validUuid } from "../services/registered-animals/animal-data.js";

const router = Router();
router.get("/mine", auth, animalEndpoint(mine));
router.post("/search", auth, animalEndpoint(searchClinicalAnimals));
router.get("/:id/history", auth, animalEndpoint(animalHistory));
router.get("/:id/history/documents/:requestId/:attachmentId", auth, animalEndpoint(downloadHistoryDocument));
router.post("/from-request", auth, animalEndpoint(fromRequest));
router.get("/:id/request-context", auth, animalEndpoint(requestContext));
router.get("/:id/documents/:sourceRequestId/:attachmentId", auth, animalEndpoint(documentContent));
router.post("/:id/confirm-microchip", auth, animalEndpoint(confirmMicrochip));

function requireAnimalContext(req, res, next) {
  if (!pickMunicipalityId(req)) return res.status(400).json({ error: "Município obrigatório para esta operação." });
  next();
}

function publicAnimal(row) {
  if (!row) return null;
  return {
    id: row.id,
    microchip: row.microchip,
    name: row.name,
    species: row.species,
    sex: row.sex,
    breed: row.breed,
    color: row.color,
    status: row.status,
  };
}

function animalServiceScope(req) {
  return { municipalityId: pickMunicipalityId(req), userId: req.user.id, internal: isInternalUser(req.user) };
}

// A microchip or an animal id from the client is only a lookup key, never proof of ownership.
function readAnimalSelector(body = {}) {
  if (body.animalId !== undefined) {
    return validUuid(String(body.animalId)) ? { animalId: String(body.animalId) } : { error: "Animal invalido." };
  }
  const microchip = normalizeChip(body.microchip);
  return microchip.length >= 4 && microchip.length <= 32 ? { microchip } : { error: "Microchip invalido." };
}

router.post("/lookup", auth, requireAnimalContext, async (req, res) => {
  const microchip = normalizeChip(req.body?.microchip);
  if (microchip.length < 4 || microchip.length > 32) {
    return res.status(400).json({ error: "Microchip invalido." });
  }

  const scope = animalServiceScope(req);
  let client;
  try {
    client = await pool.connect();
    const animal = await fetchAnimalByMicrochip(client, microchip, scope.municipalityId);
    if (!animal || !await isUserAuthorizedForAnimal(client, { ...scope, animalId: animal.id })) {
      return res.status(404).json({ error: "Animal não encontrado ou consulta não autorizada." });
    }
    res.json({ found: true, animal: publicAnimal(animal) });
  } catch (err) {
    sendFailure(res, err, "Não foi possível consultar o animal.");
  } finally {
    client?.release();
  }
});

router.post("/consult", auth, requireAnimalContext, async (req, res) => {
  const selector = readAnimalSelector(req.body);
  if (selector.error) return res.status(400).json({ error: selector.error });

  const scope = animalServiceScope(req);
  let client;
  try {
    client = await pool.connect();
    const animal = selector.animalId
      ? await fetchAnimalById(client, selector.animalId, scope.municipalityId)
      : await fetchAnimalByMicrochip(client, selector.microchip, scope.municipalityId);
    if (!animal) return res.status(404).json({ error: "Animal nao encontrado." });

    const authorized = await isUserAuthorizedForAnimal(client, { ...scope, animalId: animal.id });
    if (!authorized) return res.status(403).json({ error: "Consulta nao autorizada para este animal." });

    const tutor = await fetchActiveTutor(client, { ...scope, animalId: animal.id });
    const history = await buildAnimalServiceHistory(client, animal, scope, req.user);
    res.json({
      animal,
      tutor,
      history,
    });
  } catch (err) {
    sendFailure(res, err, "Não foi possível consultar o animal.");
  } finally {
    client?.release();
  }
});

function registerAnimalRequest(createRequest, failureMessage) {
  return async (req, res) => {
    try {
      const request = await createRequest({ ...animalServiceScope(req), user: req.user, animalId: req.params.id, body: req.body });
      res.status(201).json(request);
    } catch (error) {
      sendFailure(res, error, failureMessage);
    }
  };
}

router.post("/:id/death", auth, requireAnimalContext, registerAnimalRequest(createAnimalDeathRequest, "Não foi possível registrar a solicitação de óbito."));
router.post("/:id/transfer", auth, requireAnimalContext, registerAnimalRequest(createTutorTransferRequest, "Não foi possível registrar a solicitação de transferência."));

export default router;
