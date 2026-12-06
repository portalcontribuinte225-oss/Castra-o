import { authError } from "../services/auth/auth-security.js";
import { normalizeAnimalData, animalFingerprint, validUuid } from "../services/registered-animals/animal-data.js";
import { AnimalTutorship } from "../../../shared/request-tutorship-contract.js";
import { NON_PROCEDURE_REQUEST_KINDS } from "../../../shared/request-contract.js";
import { getTutorProfile, tutorProfileAddress } from "./tutor-profiles.js";

// The registered animals with their tutors and records. Every identity lookup keeps the municipality in its predicates.
export async function findOwnedAnimal(client, { id, userId, municipalityId, lock = false, internal = false }) {
  if (!validUuid(id)) throw authError(400, "Identificador do animal inválido.");
  const { rows } = await client.query(`SELECT a.* FROM animals a WHERE a.id = $1
    AND EXISTS (SELECT 1 FROM animal_records r WHERE r.animal_id = a.id AND r.municipality_id = $2)
    ${internal ? "" : "AND EXISTS (SELECT 1 FROM animal_tutors t JOIN users u ON u.id = t.user_id WHERE t.animal_id = a.id AND t.user_id = $3 AND t.active = TRUE AND u.municipality_id = $2)"}
    ${lock ? "FOR UPDATE OF a" : ""}`, internal ? [id, municipalityId] : [id, municipalityId, userId]);
  if (!rows[0]) throw authError(404, "Animal indisponível para esta conta e município.");
  return rows[0];
}

export async function insertCanonicalAnimal(client, { data, request, index, tutorId, sourceFingerprint }) {
  const normalized = normalizeAnimalData(data);
  const tutorship = data.tutorship || request.workflow_data?.tutorship || AnimalTutorship.WITH_TUTOR;
  const metadata = { registration: normalized, declaredMicrochip: normalized.declaredMicrochip, tutorship,
    source: { requestId: request.id, animalIndex: index, fingerprint: sourceFingerprint || animalFingerprint(data) } };
  const { rows } = await client.query(`INSERT INTO animals (microchip,name,species,sex,breed,color,birth_date,metadata)
    VALUES (NULL,$1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING *`,
  [normalized.name || null, normalized.species || null, normalized.sex || null,
    normalized.breedDescription || null, normalized.coat || null, normalized.birthDate || null, JSON.stringify(metadata)]);
  const animal = rows[0];
  if (tutorId) await client.query(`INSERT INTO animal_tutors
    (animal_id,user_id,tutor_name,tutor_email,cpf,phone,address,neighborhood,city,state,cep,municipality_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [animal.id, tutorId, request.tutor_name, request.tutor_email,
    request.cpf, request.phone, request.address, request.neighborhood, request.city, request.state, request.cep, request.municipality_id]);
  return animal;
}

export async function saveDeclaredMicrochip(client, { animal, municipalityId, chip }) {
  const { rows } = await client.query(`UPDATE animals a
    SET metadata=jsonb_set(COALESCE(a.metadata,'{}'::jsonb),'{declaredMicrochip}',to_jsonb($3::text)),updated_at=NOW()
    WHERE a.id=$1 AND COALESCE(a.microchip,'')='' AND COALESCE(a.metadata->>'declaredMicrochip','')=''
      AND EXISTS (SELECT 1 FROM animal_records r WHERE r.animal_id=a.id AND r.municipality_id=$2)
    RETURNING a.*`, [animal.id, municipalityId, chip]);
  return rows[0] || animal;
}

export async function recordAnimalRequest(client, { animalId, request, municipalityId, index, actorId }) {
  await client.query(`INSERT INTO animal_records (animal_id,request_id,municipality_id,record_type,title,data,created_by)
    SELECT $1,$2,$3,'SOLICITACAO_PROCEDIMENTO','Solicitação de procedimento aberta',$4::jsonb,$5
    WHERE NOT EXISTS (SELECT 1 FROM animal_records WHERE animal_id=$1 AND request_id=$2 AND record_type='SOLICITACAO_PROCEDIMENTO')`,
  [animalId, request.id, municipalityId, JSON.stringify({ protocol: request.protocol, sourceAnimalIndex: index }), actorId || null]);
}

export async function sourceRequest(client, { requestId, userId, municipalityId, lock = false }) {
  if (!validUuid(requestId)) throw authError(400, "Referência de solicitação inválida.");
  const { rows } = await client.query(`SELECT * FROM requests WHERE id=$1 AND tutor_id=$2 AND municipality_id=$3 ${lock ? "FOR UPDATE" : ""}`,
    [requestId, userId, municipalityId]);
  if (!rows[0]) throw authError(404, "Origem indisponível para esta conta.");
  return rows[0];
}

export async function sourceCanonicalIds(client, request, index) {
  const { rows } = await client.query(`SELECT a.id,r.data->>'sourceAnimalIndex' AS source_index,
    a.metadata->'source'->>'animalIndex' AS metadata_index FROM animal_records r JOIN animals a ON a.id=r.animal_id
    WHERE r.request_id=$1 AND r.municipality_id=$2`, [request.id, request.municipality_id]);
  const known = [request.animals[index]?.id, ...(index === 0 && request.animal_id ? [request.animal_id] : [])].filter(Boolean);
  const matched = rows.filter((row) => request.animals.length === 1 || row.source_index === String(index) || row.metadata_index === String(index));
  if (!known.length && !matched.length && rows.some((row) => row.source_index == null && row.metadata_index == null)) {
    throw authError(409, "O vínculo anterior deste animal precisa de conferência no atendimento.");
  }
  return [...new Set([...known, ...matched.map((row) => row.id)])];
}

export async function saveRequestAnimalIds(client, request, snapshots) {
  const primary = snapshots[0];
  await client.query(`UPDATE requests SET animals=$1::jsonb, animal_id=$2, animal_name=$3, species=$4,
    animal_microchip=$5, updated_at=NOW() WHERE id=$6 AND municipality_id=$7`,
  [JSON.stringify(snapshots), primary?.id || null, primary?.name || null, primary?.species || null,
    primary?.confirmedMicrochip || null, request.id, request.municipality_id]);
  Object.assign(request, { animals: snapshots, animal_id: primary?.id || null, animal_name: primary?.name || null,
    species: primary?.species || null, animal_microchip: primary?.confirmedMicrochip || null });
}

export async function trustedTutorSnapshot(client, user, municipalityId) {
  const profile = await getTutorProfile(user.id, municipalityId, client);
  if (!profile) throw authError(403, "Perfil de tutor indisponível.");
  return { tutor: profile.name, name: profile.name, cpf: profile.cpf, email: profile.email || "", phone: profile.phone || "",
    ...await tutorProfileAddress(client, profile) };
}

export async function listOwnedAnimals(client, { userId, municipalityId, query = "", cursor = "", limit = 25 }) {
  const { rows } = await client.query(`SELECT a.* FROM animals a WHERE a.id::text > $3 AND EXISTS
    (SELECT 1 FROM animal_tutors t JOIN users u ON u.id=t.user_id WHERE t.animal_id=a.id AND t.user_id=$1 AND t.active=TRUE AND u.municipality_id=$2)
    AND EXISTS (SELECT 1 FROM animal_records r WHERE r.animal_id=a.id AND r.municipality_id=$2)
    AND ($4='' OR strpos(lower(COALESCE(a.name,'')),lower($4))>0 OR strpos(lower(COALESCE(a.microchip,'')),lower($4))>0
      OR strpos(lower(COALESCE(a.metadata->>'declaredMicrochip','')),lower($4))>0)
    ORDER BY a.id LIMIT $5`, [userId, municipalityId, cursor, query, limit + 1]);
  return { rows: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
}

export async function listSourceCandidates(client, { userId, municipalityId, query = "", limit = 25 }) {
  const { rows } = await client.query(`SELECT r.id,r.animals,elem.item,elem.ordinality-1 AS animal_index
    FROM requests r CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.animals,'[]'::jsonb)) WITH ORDINALITY elem(item,ordinality)
    WHERE r.tutor_id=$1 AND r.municipality_id=$2 AND COALESCE(elem.item->>'id','')=''
      AND COALESCE(r.request_type,'') <> ALL($5::text[])
      AND ($3='' OR strpos(lower(COALESCE(elem.item->>'name','')),lower($3))>0 OR strpos(lower(COALESCE(elem.item->>'microchip','')),lower($3))>0)
    ORDER BY r.created_at DESC,r.id,elem.ordinality LIMIT $4`, [userId, municipalityId, query, limit, NON_PROCEDURE_REQUEST_KINDS]);
  return rows.map((row) => ({ sourceRequestId: row.id, animalIndex: Number(row.animal_index), fingerprint: animalFingerprint(row.item),
    name: row.item.name || "", species: row.item.species || "", declaredMicrochip: row.item.microchip || "" }));
}
