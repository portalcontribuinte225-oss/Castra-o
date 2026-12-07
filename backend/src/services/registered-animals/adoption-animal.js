import { animalView, normalizeAnimalData, requireLiveAnimal, requestMicrochipDeclaration } from "./animal-data.js";
import { findOwnedAnimal } from "../../repositories/registered-animals.js";
import { authError } from "../auth/auth-security.js";
import { AnimalRecordType } from "../../../../shared/animal-history-contract.js";
import { addressWithNumber } from "../../../../shared/tutor-address.js";
import { AnimalTutorship } from "../../../../shared/request-tutorship-contract.js";
import { DEFINED_BREED_TYPE, UNDEFINED_BREED_TYPE } from "../../../../shared/breed-options-contract.js";
import { MicrochipDeclaration } from "../../../../shared/animal-contract.js";

const adoptionProfileFields = ["breedType", "breedDescription", "coat", "dewormed", "vaccinated", "illnessHistory", "food"];

function adoptionRegistration(input = {}) {
  const data = normalizeAnimalData(input);
  if (data.breedType && ![DEFINED_BREED_TYPE, UNDEFINED_BREED_TYPE].includes(data.breedType)) throw authError(400, "Informe se a raça é definida.");
  if (data.breedType === UNDEFINED_BREED_TYPE) data.breedDescription = "";
  const registration = Object.fromEntries(adoptionProfileFields.filter((key) => Object.hasOwn(input, key)).map((key) => [key, data[key]]));
  if (data.breedType === UNDEFINED_BREED_TYPE) registration.breedDescription = "";
  if (Object.hasOwn(input, "hasChip")) {
    registration.declaredMicrochip = input.hasChip === MicrochipDeclaration.YES
      ? requestMicrochipDeclaration({ hasChip: input.hasChip, microchip: input.microchip }) : "";
  }
  return registration;
}

async function adoptionEvent(client, { adoption, type, title, data, notes = null, at, userId }) {
  await client.query(`INSERT INTO animal_records
    (animal_id, municipality_id, record_type, title, notes, data, occurred_at, created_by)
    VALUES ($1,$2,$3,$4,$5,$6::jsonb,COALESCE($7,NOW()),$8)`,
  [adoption.animal_id, adoption.municipality_id, type, title, notes,
    JSON.stringify({ adoption_id: adoption.id, ...data }), at || null, userId]);
}

export async function registerAdoptionAnimal(client, { adoption, existingAnimalId, userId, profile }) {
  const municipalityId = adoption.municipality_id;
  const existing = existingAnimalId
    ? await findOwnedAnimal(client, { id: existingAnimalId, municipalityId, internal: true, lock: true })
    : null;
  const { declaredMicrochip, ...registration } = adoptionRegistration(profile);
  const animal = existing || (await client.query(`INSERT INTO animals (name,species,sex,breed,color,metadata)
    VALUES ($1,$2,$3,$4,$5,$6::jsonb) RETURNING *`, [adoption.animal_name, adoption.species, adoption.sex,
    registration.breedDescription || null, registration.coat || null,
    JSON.stringify({ source: "adoption", adoption_id: adoption.id, declaredMicrochip, tutorship: AnimalTutorship.WITHOUT_TUTOR,
      registration: { age: adoption.age || "", ...registration } })])).rows[0];
  await adoptionEvent(client, { adoption: { ...adoption, animal_id: animal.id },
    type: AnimalRecordType.ADOPTION_REGISTRATION, title: "Cadastro para adoção", at: adoption.created_at, userId });
  if (existing && profile) return updateAdoptionAnimalProfile(client, { ...adoption, animal_id: animal.id }, profile);
  return animalView(animal);
}

export async function updateAdoptionAnimalProfile(client, { id, animal_id: animalId, municipality_id: municipalityId, animal_name, species, sex, age }, profile) {
  if (!animalId) return;
  const animal = await findOwnedAnimal(client, { id: animalId, municipalityId, internal: true, lock: true });
  const { declaredMicrochip, ...changes } = adoptionRegistration(profile);
  const metadata = animal.metadata || {};
  const managed = metadata.adoption_id === id;
  const registration = { ...metadata.registration, ...changes, ...(managed && { age: age || "" }) };
  const { rows } = await client.query(`UPDATE animals SET name=$2,species=$3,sex=$4,breed=$5,color=$6,metadata=$7::jsonb,updated_at=NOW()
    WHERE id=$1 RETURNING *`,
  [animalId, managed ? animal_name : animal.name, managed ? species : animal.species, managed ? sex : animal.sex,
    changes.breedDescription ?? animal.breed, changes.coat ?? animal.color,
    JSON.stringify({ ...metadata, registration, ...(!animal.microchip && declaredMicrochip !== undefined && { declaredMicrochip }) })]);
  return animalView(rows[0]);
}

export async function completeAdoptionAnimal(client, { adoption, tutor, notes, adoptedAt, userId }) {
  const { municipality_id: municipalityId, animal_id: animalId } = adoption;
  if (!animalId) throw authError(409, "Confira o vínculo desta ficha de adoção com o cadastro do animal.");
  const animal = await findOwnedAnimal(client, { id: animalId, municipalityId, internal: true, lock: true });
  requireLiveAnimal(animal);
  const metadata = animal.metadata || {};
  const registration = { ...metadata.registration, ...(tutor.neighborhood && { neighborhood: tutor.neighborhood }) };
  const updatedMetadata = { ...metadata, registration, tutorship: AnimalTutorship.WITH_TUTOR };
  await client.query("UPDATE animals SET metadata=$2::jsonb,updated_at=NOW() WHERE id=$1", [animalId, JSON.stringify(updatedMetadata)]);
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
    data: { microchip: animal.microchip, tutorRelationshipId: rows[0].id }, notes, at: adoptedAt, userId });
  return animalView({ ...animal, metadata: updatedMetadata });
}
