import { Router } from "express";
import { firstNonEmptyValue } from "../first-non-empty-value.js";
import { normalizeChip, withoutAnimalSize } from "../services/registered-animals/animal-data.js";
import { pool } from "../db/index.js";
import { auth, optionalAuth, requireConfigItem, requireRole, requireWorkspaceMenu } from "../middleware/auth.js";
import { requireOperationalMunicipality } from "../middleware/operational-municipality.js";
import { WorkspaceConfig, WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { userHasWorkspaceMenu } from "../services/config-permission.js";
import { findAdoption } from "../repositories/adoptions.js";
import { pagePublicAdoptions } from "../repositories/adoption-share.js";
import { isUuid } from "../repositories/request-tracking.js";
import { normalizeCpf, isValidCpf } from "../utils.js";
import { isMobilePhone, MOBILE_PHONE_MESSAGE } from "../../../shared/phone-contract.js";
import { isInternalUser, pickMunicipalityId } from "../tenant.js";
import { addAdoptionInterest, listAdoptionInterests, removeAdoptionInterest } from "../services/adoption-interests.js";
import { adoptionGallerySettings, adoptionVisibleInGallery, canManageAdoptions, publicAdoption } from "../services/adoption-public-view.js";
import { ADOPTION_OPERATOR_ROLES, ADOPTION_SETTINGS_KEY, AdoptionProcessAction, MAX_ADOPTION_PHOTO_BYTES } from "../../../shared/adoption-contract.js";
import { adoptionAgeFields, adoptionProcessChange } from "../services/adoption-process.js";
import { completeAdoptionAnimal, registerAdoptionAnimal, updateAdoptionAnimalProfile } from "../services/registered-animals/adoption-animal.js";
import { withAuthTransaction } from "../repositories/auth-users.js";
import { updateConfigValue } from "../repositories/config-values.js";
import { AUDIT_ACTIONS, auditCtx } from "../services/audit.js";
import { httpError } from "../services/http-error.js";
import { DEFAULT_LIST_PAGE_SIZE, LIST_PAGE_SIZES } from "../../../shared/list-page-contract.js";

const router = Router();
const requireAdoptionScreen = requireWorkspaceMenu(WorkspaceMenu.ADOPTION);
const requireAdoptionOperator = [requireRole(...ADOPTION_OPERATOR_ROLES), (req, res, next) =>
  isInternalUser(req.user) ? requireAdoptionScreen(req, res, next) : next(), requireOperationalMunicipality];
const requireGalleryConfiguration = [requireConfigItem(WorkspaceConfig.GENERAL_DATA), requireOperationalMunicipality];
const requireStaffScope = (req, res, next) => req.user && isInternalUser(req.user)
  ? requireOperationalMunicipality(req, res, next) : next();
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

router.get("/", optionalAuth, requireStaffScope, async (req, res) => {
  try {
    const municipalityId = req.operationalMunicipalityId || pickMunicipalityId(req);
    const canManage = canManageAdoptions(req.user)
      && (!isInternalUser(req.user) || await userHasWorkspaceMenu(req.user, municipalityId, WorkspaceMenu.ADOPTION));
    if (!municipalityId) return res.json([]);
    const { rows } = await pool.query(`
      SELECT
        a.*,
        u.name AS created_by_name,
        u.role AS created_by_role
      FROM adoptions a
      LEFT JOIN users u ON u.id = a.created_by
      WHERE a.municipality_id = $1 ORDER BY a.created_at DESC NULLS LAST, a.id DESC`, [municipalityId]);
    res.set("Cache-Control", "no-store");
    if (canManage) return res.json(rows.map(withoutAnimalSize));
    const gallery = await adoptionGallerySettings(municipalityId);
    return res.json(rows.filter((adoption) => adoptionVisibleInGallery(adoption, gallery)).map(publicAdoption));
  } catch (err) {
    res.status(500).json({ error: "Não foi possível carregar as adoções." });
  }
});

router.get("/gallery-settings", auth, ...requireGalleryConfiguration, async (req, res) => {
  try {
    res.set("Cache-Control", "no-store").json(await adoptionGallerySettings(req.operationalMunicipalityId));
  } catch {
    res.status(500).json({ error: "Não foi possível carregar as opções da galeria." });
  }
});

router.get("/gallery", async (req, res) => {
  const { municipalityId, species = "", sex = "", age = "", page = "1", pageSize = String(DEFAULT_LIST_PAGE_SIZE) } = req.query;
  if (!isUuid(municipalityId) || !["", "canino", "felino"].includes(species) || !["", "femea", "macho"].includes(sex)
    || !["", "young", "adult", "senior", "unknown"].includes(age) || typeof page !== "string" || !/^\d{1,9}$/.test(page) || Number(page) < 1
    || typeof pageSize !== "string" || !LIST_PAGE_SIZES.includes(Number(pageSize))) {
    return res.status(400).json({ error: "Revise os filtros da galeria de adoção." });
  }
  try {
    const result = await pagePublicAdoptions({ municipalityId, species, sex, age, page: Number(page), pageSize: Number(pageSize) });
    res.set("Cache-Control", "no-store").json({ ...result, items: result.items.map(publicAdoption) });
  } catch {
    res.status(500).json({ error: "Não foi possível carregar a galeria de adoção." });
  }
});

router.put("/gallery-settings", auth, ...requireGalleryConfiguration, async (req, res) => {
  const { showInProgress } = req.body || {};
  if (typeof showInProgress !== "boolean") return res.status(400).json({ error: "Informe a visibilidade dos animais em adoção." });
  try {
    const municipalityId = req.operationalMunicipalityId;
    await updateConfigValue(ADOPTION_SETTINGS_KEY, municipalityId, () => ({ showInProgress }), {
      audit: { ...auditCtx(req), municipalityId, action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "config", entityId: ADOPTION_SETTINGS_KEY, changes: { showInProgress } },
    });
    res.json({ showInProgress });
  } catch {
    res.status(500).json({ error: "Não foi possível salvar as opções da galeria." });
  }
});

router.post("/", auth, requireAdoptionOperator, async (req, res) => {
  const { animal_name, species, sex, description, health, photo_url, photos, main_photo_index } = req.body;
  const municipalityId = req.operationalMunicipalityId;
  if (req.body.animal_id && !isInternalUser(req.user)) {
    return res.status(403).json({ error: "A vinculação de um animal já cadastrado é restrita à equipe." });
  }
  try {
    const { age, age_months } = adoptionAgeFields(req.body);
    const safePhotos = Array.isArray(photos) ? photos.filter(Boolean) : [];
    const photosValidation = validatePhotos(safePhotos);
    if (!photosValidation.ok) return res.status(photosValidation.status).json({ error: photosValidation.error });

    const safeMainPhotoIndex = Number.isInteger(main_photo_index) ? main_photo_index : 0;
    const selectedPhoto = safePhotos[safeMainPhotoIndex] || safePhotos[0] || photo_url || "";
    const adoption = await withAuthTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO adoptions (animal_name, species, sex, age, description, health, photo_url, photos, main_photo_index, municipality_id, created_by, age_months)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [animal_name, species, sex, age, description, JSON.stringify(health || []), selectedPhoto, JSON.stringify(safePhotos), safeMainPhotoIndex, municipalityId, req.user.id, age_months],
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

router.post("/:id/interest", optionalAuth, async (req, res) => {
  const { name, phone, visit_date, cpf } = req.body;
  const municipalityId = pickMunicipalityId(req);
  if (!isUuid(municipalityId) || !isUuid(req.params.id)) return res.status(400).json({ error: "Informe o município e o animal da adoção." });
  if (!name || !phone) return res.status(400).json({ error: "Nome e telefone sao obrigatorios." });
  if (!isMobilePhone(phone)) return res.status(400).json({ error: MOBILE_PHONE_MESSAGE });
  if (cpf && !isValidCpf(cpf)) return res.status(400).json({ error: "CPF invalido." });

  try {
    const normalizedCpf = normalizeCpf(cpf);
    const adoption = await addAdoptionInterest({ adoptionId: req.params.id, municipalityId }, {
      name, phone, visit_date: visit_date || null, ...(normalizedCpf ? { cpf: normalizedCpf } : {}),
    });
    if (!adoption) return res.status(404).json({ error: "Animal não encontrado." });
    res.json(publicAdoption(adoption));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível registrar o interesse." });
  }
});

router.get("/:id/interests", auth, requireAdoptionOperator, async (req, res) => {
  try {
    const interests = await listAdoptionInterests({ adoptionId: req.params.id, municipalityId: req.operationalMunicipalityId });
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
    const adoption = await removeAdoptionInterest({ adoptionId: req.params.id, municipalityId: req.operationalMunicipalityId }, interestId);
    if (!adoption) return res.status(404).json({ error: "Animal não encontrado." });
    res.json(withoutAnimalSize(adoption));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível remover o interesse." });
  }
});

router.patch("/:id", auth, requireAdoptionOperator, async (req, res) => {
  const action = req.body.process_action;
  const isAdoptionConfirm = action === AdoptionProcessAction.COMPLETE;
  if (Object.hasOwn(req.body, "status")) return res.status(400).json({ error: "Use uma ação do processo para alterar o status." });
  const allowed = ["animal_name", "species", "sex", "description", "health", "photo_url", "photos", "main_photo_index", "animal_microchip"];
  const incomingEntries = Object.entries(req.body).filter(([k]) => allowed.includes(k));
  const changesAge = Object.hasOwn(req.body, "age") || Object.hasOwn(req.body, "age_months");
  if (!incomingEntries.length && !action && !changesAge) return res.status(400).json({ error: "Nenhum campo valido." });

  if (Object.prototype.hasOwnProperty.call(req.body, "photos")) {
    const safePhotos = Array.isArray(req.body.photos) ? req.body.photos.filter(Boolean) : req.body.photos;
    const photosValidation = validatePhotos(safePhotos);
    if (!photosValidation.ok) return res.status(photosValidation.status).json({ error: photosValidation.error });
  }

  const entries = incomingEntries.map(([k, v]) => {
    if (k === "health" || k === "photos") return [k, JSON.stringify(v || [])];
    if (k === "animal_microchip") return [k, normalizeChip(v) || null];
    return [k, v];
  });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: existingRows } = await client.query(
      "SELECT * FROM adoptions WHERE id=$1 AND municipality_id = $2 FOR UPDATE",
      [req.params.id, req.operationalMunicipalityId],
    );
    if (!existingRows[0]) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Animal nao encontrado." });
    }

    const existing = existingRows[0];
    const fields = new Map(entries);
    if (changesAge) for (const [key, value] of Object.entries(adoptionAgeFields(req.body))) fields.set(key, value);
    if (action) {
      const change = adoptionProcessChange(existing, { action, interestId: req.body.interest_id, reason: req.body.reason, actor: req.authUser || req.user });
      for (const [key, value] of Object.entries(change)) fields.set(key, value);
    }
    if (isAdoptionConfirm) {
      const microchip = normalizeChip(firstNonEmptyValue(req.body.animal_microchip, existing.animal_microchip));
      if (!microchip) throw httpError(400, "Microchip obrigatório para confirmar a adoção.");
      const adoptedAt = req.body.adopted_at ? new Date(req.body.adopted_at) : new Date();
      if (Number.isNaN(adoptedAt.getTime())) throw httpError(400, "Informe uma data de adoção válida.");
      const selected = existing.interests.find(({ id }) => id === existing.selected_interest_id);
      const tutor = normalizeTutorPayload({ ...req.body.adoption_tutor,
        tutor: req.body.adoption_tutor?.tutor || selected.name, phone: req.body.adoption_tutor?.phone || selected.phone });
      const notes = String(req.body.adoption_notes || "");
      const animal = await completeAdoptionAnimal(client, { adoption: existing, microchip, tutor, notes, adoptedAt, userId: req.user.id });
      fields.set("animal_microchip", animal.microchip);
      fields.set("adopted_at", adoptedAt);
      fields.set("adoption_tutor", JSON.stringify(tutor));
      fields.set("adoption_notes", notes);
    }

    const set = [...fields.keys()].map((k, i) => `${k}=$${i + 1}`).join(", ");
    const { rows } = await client.query(
      `UPDATE adoptions SET ${set} WHERE id=$${fields.size + 1} AND municipality_id=$${fields.size + 2} RETURNING *`,
      [...fields.values(), req.params.id, req.operationalMunicipalityId],
    );
    if (["animal_name", "species", "sex", "age"].some((key) => fields.has(key))) {
      await updateAdoptionAnimalProfile(client, rows[0]);
    }
    const adoption = await findAdoption({ adoptionId: rows[0].id, municipalityId: rows[0].municipality_id ?? undefined }, client);
    await client.query("COMMIT");
    res.json(withoutAnimalSize(adoption ?? rows[0]));
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    res.status(err.status || 500).json({ error: err.status ? err.message : "Não foi possível atualizar a adoção." });
  } finally {
    client.release();
  }
});

router.delete("/:id", auth, requireAdoptionOperator, async (req, res) => {
  try {
    await pool.query("DELETE FROM adoptions WHERE id=$1 AND municipality_id=$2", [req.params.id, req.operationalMunicipalityId]);
    res.status(204).end();
  } catch (err) {
    res.status(500).json({ error: "Não foi possível remover a adoção." });
  }
});

export default router;
