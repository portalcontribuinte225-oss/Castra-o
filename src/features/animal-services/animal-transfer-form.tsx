import React, { useState } from "react";
import { api } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { animalServiceFieldStyle, animalServiceTextareaStyle } from "./animal-service-form-styles";
import { TutorFields } from "../tutor-data/tutor-fields";
import type { TutorFieldsValues } from "../tutor-data/tutor-data";
import { buildTransferPayload, describeAnimal, emptyTransferForm, validateTransferForm } from "./animal-service-forms";
import { AnimalServiceSent } from "./animal-service-sent";
import type { AnimalSummary } from "./animal-service-types";
import { useAnimalServiceRequest } from "./use-animal-service-request";

export function AnimalTransferForm({ animal, onBack }: { animal: AnimalSummary; onBack: () => void }) {
  const request = useAnimalServiceRequest(animal.id, api.createAnimalTransferRequest);
  const [form, setForm] = useState(emptyTransferForm);
  if (request.created) return <AnimalServiceSent title="Solicitação de troca enviada para análise." protocol={request.created.protocol} onBack={onBack} />;

  function changeTutor(patch: Partial<TutorFieldsValues>) {
    setForm((current) => ({
      ...current, ...Object.fromEntries(Object.entries(patch).map(([key, value]) => [`target_tutor_${key}`, value])),
    }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const issue = validateTransferForm(form);
    if (issue) { request.fail(issue); return; }
    void request.send(buildTransferPayload(form));
  }

  return <Card as="form" className="tw:grid tw:gap-4 tw:p-5" onSubmit={submit}>
    <h2 className="tw:m-0">Trocar tutor</h2>
    <p className="svc-step-context">{describeAnimal(animal)}</p>
    <Card tone="page" className="tw:p-4">
      <TutorFields title="Novo tutor" nameMaxLength={120} requiredFields={["name", "cpf"]} disabled={request.saving}
        values={{ name: form.target_tutor_name, cpf: form.target_tutor_cpf, email: form.target_tutor_email, phone: form.target_tutor_phone,
          cep: form.target_tutor_cep, state: form.target_tutor_state, address: form.target_tutor_address,
          neighborhood: form.target_tutor_neighborhood, city: form.target_tutor_city }} onChange={changeTutor} />
    </Card>
    <label className={animalServiceFieldStyle}><span>Motivo</span><textarea data-ui-input="" className={animalServiceTextareaStyle} rows={3}
      maxLength={1000} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
      placeholder="Descreva o motivo da transferência..." /></label>
    {request.error && <p className="form-error" role="alert">{request.error}</p>}
    <div className="svc-modal-footer">
      <Button variant="outline" onClick={onBack}>Cancelar</Button>
      <Button type="submit" disabled={request.saving}>{request.saving ? "Enviando..." : "Solicitar troca"}</Button>
    </div>
  </Card>;
}
