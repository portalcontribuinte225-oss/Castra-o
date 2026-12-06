import { Router } from "express";
import { firstNonEmptyValue } from "../first-non-empty-value.js";
import { normalizeChip, withoutAnimalSize } from "../services/registered-animals/animal-data.js";
import { pool } from "../db/index.js";
import { auth, optionalAuth, requireRole, requireWorkspaceMenu } from "../middleware/auth.js";
import { WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { userHasWorkspaceMenu } from "../services/config-permission.js";
import { findAdoption } from "../repositories/adoptions.js";
import { isUuid } from "../repositories/request-tracking.js";
import { normalizeCpf, isValidCpf, isValidPhone } from "../utils.js";
import { isGlobalUser, isInternalUser, pickMunicipalityId, requireMunicipality } from "../tenant.js";
import { addAdoptionInterest, listAdoptionInterests, removeAdoptionInterest } from "../services/adoption-interests.js";
import { ADOPTION_OPERATOR_ROLES, canManageAdoptions, publicAdoption } from "../services/adoption-public-view.js";
import { AdoptionStatus, MAX_ADOPTION_PHOTO_BYTES } from "../../../shared/adoption-contract.js";
import { completeAdoptionAnimal, registerAdoptionAnimal, updateAdoptionAnimalProfile } from "../services/registered-animals/adoption-animal.js";
import { withAuthTransaction } from "../repositories/auth-users.js";

const router = Router();
const requireAdoptionScreen = requireWorkspaceMenu(WorkspaceMenu.ADOPTION);
const requireAdoptionOperator = [requireRole(...ADOPTION_OPERATOR_ROLES), (req, res, next) =>
  isInternalUser(req.user) ? requireAdoptionScreen(req, res, next) : next()];
const MAX_ADOPTION_PHOTOS = 5;
const MAX_ADOPTION_TOTAL_BYTES = 8 * 1024 * 1024;

function estimatePhotoBytes(photo = "") {
  if (typeof photo !== "string" || !photo) return 0;
  const commaIndex = photo.indexOf(",");
  if (photo.startsWith("data:") && commaIndex !== -1) {
    return Buffer.byteLength(photo.slice(commaIndex + 1), "base64");
  }
  return Buffer.byteLength(photo, "utf8");
}

function validatePhotos(photos = []) {
  if (!Array.isArray(photos)) {
    return { ok: false, status: 400, error: "Formato de fotos invalido." };
  }

  if (photos.length > MAX_ADOPTION_PHOTOS) {
    return { ok: false, status: 400, error: `Limite de ${MAX_ADOPTION_PHOTOS} imagens por animal.` };
  }

  const sizes = photos.map((photo) => estimatePhotoBytes(photo));
  if (sizes.some((size) => size > MAX_ADOPTION_PHOTO_BYTES)) {
    return {
      ok: false,
      status: 413,
      error: `Cada imagem pode ter no maximo ${Math.floor(MAX_ADOPTION_PHOTO_BYTES / (1024 * 1024))}MB.`,
    };
  }

  const total = sizes.reduce((acc, size) => acc + size, 0);
  if (total > MAX_ADOPTION_TOTAL_BYTES) {
    return {
      ok: false,
      status: 413,
      error: `Total de imagens excedido. Limite: ${Math.floor(MAX_ADOPTION_TOTAL_BYTES / (1024 * 1024))}MB.`,
    };
  }

  return { ok: true };
}

function normalizeTutorPayload(value = {}) {
  if (!value || typeof value !== "object") return {};
  return {
    tutor: String(value.tutor || value.name || "").trim(),
    cpf: normalizeCpf(value.cpf),
    cep: String(value.cep || "").trim(),
    number: String(value.number || "").trim(),
    address: String(value.address || "").trim(),
    neighborhood: String(value.neighborhood || "").trim(),
    city: String(value.city || "").trim(),
    state: String(value.state || "").trim().toUpperCase().slice(0, 2),
    email: String(value.email || "").trim().toLowerCase(),
    phone: String(value.phone || "").trim(),
  };
}

router.get("/", optionalAuth, async (req, res) => {
  try {
    const municipalityId = pickMunicipalityId(req);
    const canManage = canManageAdoptions(req.user)
      && (!isInternalUser(req.user) || await userHasWorkspaceMenu(req.user, municipalityId, WorkspaceMenu.ADOPTION));
    const baseSelect = `
      SELECT
        a.*,
        u.name AS created_by_name,
        u.role AS created_by_role
      FROM adoptions a
      LEFT JOIN users u ON u.id = a.created_by
    `;
    const query = municipalityId
      ? { text: `${baseSelect} WHERE a.municipality_id = $1 ORDER BY a.created_at DESC`, values: [municipalityId] }
      : isGlobalUser(req.user)
      ? { text: `${baseSelect} ORDER BY a.created_at DESC`, values: [] }
      : { text: "SELECT * FROM adoptions WHERE 1=0", values: [] };
    const { rows } = await pool.query(query.text, query.values);
    res.json(rows.map(canManage ? withoutAnimalSize : publicAdoption));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/", auth, requireAdoptionOperator, async (req, res) => {
  const { animal_name, species, sex, age, description, health, photo_url, photos, main_photo_index } = req.body;
  const municipalityId = requireMunicipality(req, res);
  if (!municipalityId) return;
  if (req.body.animal_id && !isInternalUser(req.user)) {
    return res.status(403).json({ error: "A vinculação de um animal já cadastrado é restrita à equipe." });
  }
  try {
    const safePhotos = Array.isArray(photos) ? photos.filter(Boolean) : [];
    const photosValidation = validatePhotos(safePhotos);
    if (!photosValidation.ok) return res.status(photosValidation.status).json({ error: photosValidation.error });

    const safeMainPhotoIndex = Number.isInteger(main_photo_index) ? main_photo_index : 0;
    const selectedPhoto = safePhotos[safeMainPhotoIndex] || safePhotos[0] || photo_url || "";
    const adoption = await withAuthTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO adoptions (animal_name, species, sex, age, description, health, photo_url, photos, main_photo_index, municipality_id, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [animal_name, species, sex, age, description, JSON.stringify(health || []), selectedPhoto, JSON.stringify(safePhotos), safeMainPhotoIndex, municipalityId, req.user.id],
      );
      const animal = await registerAdoptionAnimal(client, { adoption: rows[0], existingAnimalId: req.body.animal_id, userId: req.user.id });
      await client.query("UPDATE adoptions SET animal_id=$1 WHERE id=$2 AND municipality_id=$3", [animal.id, rows[0].id, municipalityId]);
      return (await findAdoption({ adoptionId: rows[0].id, municipalityId }, client)) ?? { ...rows[0], animal_id: animal.id };
    });
    res.status(201).json(withoutAnimalSize(adoption));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : "Não foi possível cadastrar o animal para adoção." });
  }
});

function interestScope(req) {
  const municipalityId = pickMunicipalityId(req);
  return {
    adoptionId: req.params.id,
    municipalityId: req.user && !isGlobalUser(req.user) ? municipalityId : municipalityId ?? undefined,
  };
}

router.post("/:id/interest", optionalAuth, async (req, res) => {
  const { name, phone, visit_date, cpf } = req.body;
  if (!name || !phone) return res.status(400).json({ error: "Nome e telefone sao obrigatorios." });
  if (!isValidPhone(phone)) return res.status(400).json({ error: "Telefone invalido." });
  if (cpf && !isValidCpf(cpf)) return res.status(400).json({ error: "CPF invalido." });

  try {
    const normalizedCpf = normalizeCpf(cpf);
    const adoption = await addAdoptionInterest(interestScope(req), {
      name, phone, visit_date: visit_date || null, ...(normalizedCpf ? { cpf: normalizedCpf } : {}),
    });
    if (!adoption) return res.status(404).json({ error: "Animal não encontrado." });
    res.json(publicAdoption(adoption));
  } catch {
    res.status(500).json({ error: "Não foi possível registrar o interesse." });
  }
});

router.get("/:id/interests", auth, requireAdoptionOperator, async (req, res) => {
  try {
    const interests = await listAdoptionInterests(interestScope(req));
    if (!interests) return res.status(404).json({ error: "Animal não encontrado." });
    res.set("Cache-Control", "no-store").json(interests);
  } catch {
    res.status(500).json({ error: "Não foi possível carregar os interessados." });
  }
});

router.delete("/:id/interest/:interestId", auth, requireAdoptionOperator, async (req, res) => {
  const { interestId } = req.params;
  if (!isUuid(interestId)) return res.status(400).json({ error: "Identificador do interesse inválido." });
  try {
    const adoption = await removeAdoptionInterest(interestScope(req), interestId);
    if (!adoption) return res.status(404).json({ error: "Animal não encontrado." });
    res.json(withoutAnimalSize(adoption));
  } catch {
    res.status(500).json({ error: "Não foi possível remover o interesse." });
  }
});

router.patch("/:id", auth, requireAdoptionOperator, async (req, res) => {
  const allowed = ["status", "animal_name", "species", "sex", "age", "description", "health", "photo_url", "photos", "main_photo_index", "adopted_at", "animal_microchip", "adoption_tutor", "adoption_notes"];
  const incomingEntries = Object.entries(req.body).filter(([k]) => allowed.includes(k));
  if (!incomingEntries.length) return res.status(400).json({ error: "Nenhum campo valido." });

  if (Object.prototype.hasOwnProperty.call(req.body, "photos")) {
    const safePhotos = Array.isArray(req.body.photos) ? req.body.photos.filter(Boolean) : req.body.photos;
    const photosValidation = validatePhotos(safePhotos);
    if (!photosValidation.ok) return res.status(photosValidation.status).json({ error: photosValidation.error });
  }

  const entries = incomingEntries.map(([k, v]) => {
    if (k === "health" || k === "photos") return [k, JSON.stringify(v || [])];
    if (k === "adoption_tutor") return [k, JSON.stringify(normalizeTutorPayload(v))];
    if (k === "animal_microchip") return [k, normalizeChip(v) || null];
    return [k, v];
  });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: existingRows } = await client.query(
      `SELECT * FROM adoptions WHERE id=$1${isGlobalUser(req.user) ? "" : " AND municipality_id = $2"} FOR UPDATE`,
      isGlobalUser(req.user) ? [req.params.id] : [req.params.id, req.user.municipalityId],
    );
    if (!existingRows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Animal nao encontrado." });
    }

    const fields = [...entries];
    const microchip = normalizeChip(firstNonEmptyValue(req.body.animal_microchip, existingRows[0].animal_microchip));
    const wasAdopted = existingRows[0].status === AdoptionStatus.ADOPTED;
    const isAdoptionConfirm = req.body.status === AdoptionStatus.ADOPTED || (!wasAdopted && entries.some(([key]) => key === "adopted_at"));

    if (isAdoptionConfirm && !microchip) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Microchip obrigatorio para confirmar a adocao." });
    }

    if (isAdoptionConfirm && microchip) {
      const adoptedAt = req.body.adopted_at ? new Date(req.body.adopted_at) : new Date();
      const tutor = normalizeTutorPayload(firstNonEmptyValue(req.body.adoption_tutor, existingRows[0].adoption_tutor, {}));
      const notes = firstNonEmptyValue(req.body.adoption_notes, existingRows[0].adoption_notes, "");
      const adoptionSnapshot = { ...existingRows[0], ...Object.fromEntries(entries) };
      const animal = await completeAdoptionAnimal(client, { adoption: adoptionSnapshot, microchip, tutor, notes, adoptedAt, userId: req.user.id, wasAdopted });
      if (!fields.some(([key]) => key === "animal_microchip")) fields.push(["animal_microchip", animal.microchip]);
    }

    const set = fields.map(([k], i) => `${k}=$${i + 1}`).join(", ");
    const vals = fields.map(([, v]) => v);
    const scope = isGlobalUser(req.user) ? "" : ` AND municipality_id = $${fields.length + 2}`;
    const scopedVals = isGlobalUser(req.user) ? [...vals, req.params.id] : [...vals, req.params.id, req.user.municipalityId];
    const { rows } = await client.query(
      `UPDATE adoptions SET ${set} WHERE id=$${fields.length + 1}${scope} RETURNING *`,
      scopedVals,
    );
    if (entries.some(([key]) => ["animal_name", "species", "sex", "age"].includes(key))) {
      await updateAdoptionAnimalProfile(client, rows[0]);
    }
    const adoption = await findAdoption({ adoptionId: rows[0].id, municipalityId: rows[0].municipality_id ?? undefined }, client);
    await client.query("COMMIT");
    res.json(withoutAnimalSize(adoption ?? rows[0]));
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    res.status(err.status || 500).json({ error: err.message });
  } finally {
    client.release();
  }
});

router.delete("/:id", auth, requireAdoptionOperator, async (req, res) => {
  try {
    const scope = isGlobalUser(req.user) ? "" : " AND municipality_id = $2";
    const values = isGlobalUser(req.user) ? [req.params.id] : [req.params.id, req.user.municipalityId];
    await pool.query(`DELETE FROM adoptions WHERE id=$1${scope}`, values);
    res.status(204).end();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
