import { queryAnimalServiceHistory } from "../../repositories/animal-service-records.js";
import { visibleRequest } from "../request-visibility.js";

export async function buildAnimalServiceHistory(client, animal, scope, user) {
  const { records, requests } = await queryAnimalServiceHistory(client, animal, scope);
  const recordEntries = records.map((record) => ({
    source: "animal_records",
    type: record.record_type,
    title: record.title,
    notes: record.notes,
    data: record.data || {},
    request_id: record.request_id,
    occurred_at: record.occurred_at || record.created_at,
  }));

  const requestEntries = requests.map((storedRequest) => {
    const request = visibleRequest(storedRequest, user);
    const workflow = request.workflow_data || {};
    return {
      source: "requests",
      type: request.request_type || "SOLICITACAO",
      title: request.protocol ? `Solicitacao ${request.protocol}` : "Solicitacao",
      status: request.status,
      notes: request.notes,
      request_id: request.id,
      protocol: request.protocol,
      data: {
        registration: {
          protocol: request.protocol,
          request_type: request.request_type,
          status: request.status,
          tutor_name: request.tutor_name,
          tutor_email: request.tutor_email,
          cpf: request.cpf,
          phone: request.phone,
          address: request.address,
          neighborhood: request.neighborhood,
          city: request.city,
          state: request.state,
          cep: request.cep,
          animal_name: request.animal_name,
          animal_microchip: request.animal_microchip,
          species: request.species,
          animals: request.animals || [],
          municipality: request.municipality,
          municipality_id: request.municipality_id,
          schedule_date: request.schedule_date,
          schedule_location_name: request.schedule_location_name,
          schedule_address: request.schedule_address,
          schedule_address_url: request.schedule_address_url,
          schedule_municipality: request.schedule_municipality,
          responsible_unit: request.responsible_unit,
          veterinarian: request.veterinarian,
          notes: request.notes,
          documents: request.documents || [],
          signed_at: request.signed_at,
          created_at: request.created_at,
          updated_at: request.updated_at,
          workflow_data: workflow,
        },
        workflow_data: workflow,
        history: request.history || [],
        schedule_date: request.schedule_date,
        schedule_location_name: request.schedule_location_name,
        schedule_address: request.schedule_address,
        responsible_unit: request.responsible_unit,
        veterinarian: request.veterinarian,
        death_date: request.death_date,
        death_cause: request.death_cause,
        target_tutor_name: request.target_tutor_name,
        target_tutor_cpf: request.target_tutor_cpf,
      },
      occurred_at: request.created_at || request.updated_at,
    };
  });

  return [...recordEntries, ...requestEntries].sort(
    (a, b) => new Date(b.occurred_at || 0).getTime() - new Date(a.occurred_at || 0).getTime(),
  );
}
