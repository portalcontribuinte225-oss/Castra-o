import { isGlobalUser } from "../tenant.js";
import { isAccreditedRole } from "../../../shared/access-request-contract.js";

// Keep the fields used by the workspace, including the signed review metadata, out of the attachment payloads.
const summaryColumns = `id, municipality_id, protocol, request_type, status, origin, tags, adoption_id,
  tutor_id, tutor_name, tutor_email, cpf, phone, address, neighborhood, city, state, cep,
  animal_id, animal_microchip, animal_name, species, animals, municipality,
  assigned_sector, responsible_unit, schedule_date, schedule_location_name, schedule_address,
  schedule_address_url, schedule_municipality, signed_at, notes, workflow_data, history,
  created_at, updated_at,
  (SELECT jsonb_agg(item - ARRAY['dataUrl', 'data_url', 'content'] ORDER BY position)
   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(documents) = 'array' THEN documents ELSE '[]'::jsonb END)
     WITH ORDINALITY AS attachments(item, position) WHERE jsonb_typeof(item) = 'object') AS documents`;

export async function listRequestRows(database, user, { summary = false, municipalityId } = {}) {
  const columns = summary ? summaryColumns : "*";
  const { clause, values } = user.role === "tutor" || isAccreditedRole(user.role)
    ? { clause: "WHERE tutor_id = $1 AND municipality_id = $2", values: [user.id, user.municipalityId] }
    : isGlobalUser(user) && !municipalityId
      ? { clause: "", values: [] }
      : { clause: "WHERE municipality_id = $1", values: [municipalityId || user.municipalityId] };
  const query = [`SELECT ${columns} FROM requests`, clause, "ORDER BY created_at DESC"].filter(Boolean).join(" ");
  return (await database.query(query, values)).rows;
}
