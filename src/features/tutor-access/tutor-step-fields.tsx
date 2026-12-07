import { Card } from "../../components/card";
import { TutorFields } from "../tutor-data/tutor-fields";
import { registrationContactIssues } from "../tutor-data/tutor-data";
import type { TutorFieldsValues } from "../tutor-data/tutor-data";

export interface TutorStepData extends Omit<TutorFieldsValues, "name"> {
  tutor: string;
  latitude: string;
  longitude: string;
}

export interface TutorStepFieldsProps {
  data: TutorStepData;
  // The tutor is identified (name and CPF are required): always for a tutor, and when the answer about the tutor asks for one.
  identityRequired: boolean;
  nameInvalid: boolean;
  nameIssue: string;
  cpfInvalid: boolean;
  // The neighborhoods the municipality registered; with none, the field is free text.
  neighborhoodNames: string[];
  showErrors: boolean;
  onChange: (patch: Partial<TutorStepData>) => void;
  municipality?: { name: string; state: string; cep?: string };
  cepIssue?: string;
  onCepIssue?: (issue: string) => void;
}

// The Tutor step of the request, the same for the public form and for the one the staff fills: who is responsible, where they live and
// how to reach them.
export function TutorStepFields({ data, identityRequired, nameInvalid, nameIssue, cpfInvalid, neighborhoodNames, showErrors, onChange,
  municipality, cepIssue, onCepIssue }: TutorStepFieldsProps) {
  const issues = registrationContactIssues(data.email, data.phone, showErrors);
  return <Card className="form-sub-card">
    <TutorFields values={{ ...data, name: data.tutor }} neighborhoodNames={neighborhoodNames}
      municipalityAddress={municipality} onCepIssue={onCepIssue} readOnlyFields={municipality ? ["city", "state"] : undefined}
      requiredFields={identityRequired ? ["name", "cpf", "phone"] : ["phone"]}
      issues={{ ...issues, cep: cepIssue, name: nameInvalid ? nameIssue : undefined, cpf: cpfInvalid ? "Informe um CPF válido." : undefined }}
      onChange={({ name, ...patch }) => onChange({ ...patch, ...(name === undefined ? {} : { tutor: name }) })} />
    {data.latitude && data.longitude && <p className="map-selected-place">Localização registrada: {data.latitude}, {data.longitude}.</p>}
  </Card>;
}
