import { animalView, normalizeChip } from "./animal-data.js";
import { findOwnedAnimal } from "../../repositories/registered-animals.js";
import { authError } from "../auth/auth-security.js";
import { AnimalRecordType } from "../../../../shared/animal-history-contract.js";
import { addressWithNumber } from "../../../../shared/tutor-address.js";

async function adoptionEvent(client, { adoption, type, title, data, notes = null, at, userId }) {
  await client.query(`INSERT INTO animal_records
    (animal_id, municipality_id, record_type, title, notes, data, occurred_at, created_by)
    VALUES ($1,$2,$3,$4,$5,$6::jsonb,COALESCE($7,NOW()),$8)`,
  [adoption.animal_id, adoption.municipality_id, type, title, notes,
    JSON.stringify({ adoption_id: adoption.id, ...data }), at || null, userId]);
}

export async function registerAdoptionAnimal(client, { adoption, existingAnimalId, userId }) {
  const municipalityId = adoption.municipality_id;
  const existing = existingAnimalId
    ? await findOwnedAnimal(client, { id: existingAnimalId, municipalityId, internal: true, lock: true })
    : null;
  const animal = existing || (await client.query(`INSERT INTO animals (name,species,sex,size,metadata)
    VALUES ($1,$2,$3,$4,$5::jsonb) RETURNING *`, [adoption.animal_name, adoption.species, adoption.sex,
    adoption.size || null, JSON.stringify({ source: "adoption", adoption_id: adoption.id, registration: { age: adoption.age || "" } })])).rows[0];
  await adoptionEvent(client, { adoption: { ...adoption, animal_id: animal.id },
    type: AnimalRecordType.ADOPTION_REGISTRATION, title: "Cadastro para adoção", at: adoption.created_at, userId });
  return animalView(animal);
}

export async function updateAdoptionAnimalProfile(client, { id, animal_id: animalId, municipality_id: municipalityId, animal_name, species, sex, age }) {
  if (!animalId) return;
  await client.query(`UPDATE animals a SET name=$4,species=$5,sex=$6,updated_at=NOW(),
      metadata=jsonb_set(a.metadata,'{registration}',COALESCE(a.metadata->'registration','{}'::jsonb) || jsonb_build_object('age',COALESCE($7::text,'')))
    WHERE a.id=$1 AND a.metadata->>'adoption_id'=$3
      AND EXISTS (SELECT 1 FROM animal_records r WHERE r.animal_id=$1 AND r.municipality_id=$2)`,
  [animalId, municipalityId, id, animal_name, species, sex, age]);
}

export async function completeAdoptionAnimal(client, { adoption, microchip, tutor, notes, adoptedAt, userId, wasAdopted }) {
  const { municipality_id: municipalityId, animal_id: animalId } = adoption;
  if (!animalId) throw authError(409, "Confira o vínculo desta ficha de adoção com o cadastro do animal.");
  const animal = await findOwnedAnimal(client, { id: animalId, municipalityId, internal: true, lock: true });
  const chip = normalizeChip(microchip);
  if (chip.length < 4 || chip.length > 32) throw authError(400, "Microchip deve ter entre 4 e 32 caracteres.");
  if (animal.microchip && animal.microchip !== chip) throw authError(409, "Confira o microchip do animal cadastrado.");
  if (wasAdopted) {
    const previous = await client.query(`SELECT 1 FROM animal_records WHERE animal_id=$1 AND municipality_id=$2
      AND record_type=$3 AND data->>'adoption_id'=$4 LIMIT 1`, [animalId, municipalityId, AnimalRecordType.ADOPTED, adoption.id]);
    if (previous.rows.length) return animalView(animal);
  }
  try {
    if (!animal.microchip) await client.query("UPDATE animals SET microchip=$2,updated_at=NOW() WHERE id=$1", [animalId, chip]);
  } catch (error) {
    if (error.code === "23505") throw authError(409, "Microchip já vinculado. Confira o cadastro antes de confirmar a adoção.");
    throw error;
  }
  await client.query(`UPDATE animal_tutors SET active=FALSE,ended_at=NOW()
    WHERE animal_id=$1 AND municipality_id=$2 AND active`, [animalId, municipalityId]);
  const { rows } = await client.query(`INSERT INTO animal_tutors
    (animal_id,municipality_id,user_id,tutor_name,tutor_email,cpf,phone,address,neighborhood,city,state,cep,started_at)
    VALUES ($1,$2,(SELECT u.id FROM tutor_profiles p JOIN users u ON u.id=p.user_id
      WHERE p.municipality_id=$2 AND u.municipality_id=$2 AND p.cpf=$5 AND u.active AND u.role='tutor' LIMIT 1),
      $3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
  [animalId, municipalityId, tutor.tutor || null, tutor.email || null, tutor.cpf || null, tutor.phone || null,
    addressWithNumber(tutor.address, tutor.number) || null, tutor.neighborhood || null, tutor.city || null,
    tutor.state || null, tutor.cep || null, adoptedAt]);
  await adoptionEvent(client, { adoption, type: AnimalRecordType.ADOPTED, title: "Adoção confirmada",
    data: { microchip: chip, tutorRelationshipId: rows[0].id }, notes, at: adoptedAt, userId });
  return animalView({ ...animal, microchip: chip });
}
