import { useEffect, useId, useRef } from "react";
import type { ComponentProps } from "react";
import { ConfigField, configFieldStyle } from "../../components/ui";
import { fieldControlStyle } from "../../components/input";
import { formatCep, formatCpf, formatPhone, normalizeText, onlyDigits } from "../../utils";
import { lookupCep } from "../address/cep-lookup";
import type { CepAddress } from "../address/cep-lookup";
import { CepLookupStatus, useCepLookup } from "../address/use-cep-lookup";
import { findNeighborhoodName, neighborhoodChoices } from "../neighborhoods/neighborhoods";
import type { TutorField, TutorFieldsValues } from "./tutor-data";

interface TutorFieldsProps {
  values: TutorFieldsValues;
  onChange?: (patch: Partial<TutorFieldsValues>) => void;
  title?: string;
  nameMaxLength?: number;
  disabled?: boolean;
  readOnlyFields?: readonly TutorField[];
  requiredFields?: readonly TutorField[];
  neighborhoodNames?: string[];
  issues?: Partial<Record<TutorField, string>>;
  municipalityAddress?: { name: string; state: string; cep?: string };
  onCepIssue?: (issue: string) => void;
}

type FieldProps = Omit<ComponentProps<typeof ConfigField>, "className" | "onChange" | "readOnly" | "value">;

const masks: Partial<Record<TutorField, (value: string) => string>> = {
  cpf: formatCpf,
  phone: formatPhone,
  cep: formatCep,
  state: (value) => value.replace(/[^a-zA-Z]/g, "").slice(0, 2).toUpperCase(),
};

const cepMessages: Partial<Record<CepLookupStatus, string>> = {
  [CepLookupStatus.LOADING]: "Buscando endereço...",
  [CepLookupStatus.NOT_FOUND]: "Preencha o endereço manualmente.",
  [CepLookupStatus.FOUND]: "Confira o endereço e complete com o número.",
};

export function TutorFields({ values, onChange, title = "Dados do tutor", nameMaxLength = 160, disabled = false, readOnlyFields = [],
  requiredFields = [], neighborhoodNames = [], issues = {}, municipalityAddress, onCepIssue }: TutorFieldsProps) {
  const fieldId = useId();
  const filledStreet = useRef("");
  const editable = Boolean(onChange) && !disabled;
  const { status, cancelLookup, searchCep } = useCepLookup(editable);
  const cepMessage = issues.cep ? "" : cepMessages[status];
  const selectedNeighborhood = findNeighborhoodName(neighborhoodNames, values.neighborhood) || values.neighborhood;
  useEffect(() => {
    filledStreet.current = "";
  }, [editable]);

  function change(key: TutorField, text: string) {
    if (!editable || readOnlyFields.includes(key)) return;
    const value = masks[key]?.(text) ?? text;
    onChange?.({ [key]: value });
    if (key === "cep") {
      onCepIssue?.("");
      void searchCep(value, applyCepAddress);
    }
    else if (["address", "neighborhood", "city", "state"].includes(key)) cancelLookup();
  }

  async function applyCepAddress(found: CepAddress, signal: AbortSignal) {
    if (municipalityAddress?.name) {
      const sameState = normalizeText(found.state) === normalizeText(municipalityAddress.state);
      const sameName = normalizeText(found.city) === normalizeText(municipalityAddress.name);
      const referenceCep = onlyDigits(municipalityAddress.cep || "");
      const reference = sameState && !sameName && referenceCep.length === 8 ? await lookupCep(referenceCep, signal) : null;
      if (signal.aborted) return;
      if (!sameState || (!sameName && normalizeText(found.city) !== normalizeText(reference?.city || ""))) {
        onCepIssue?.(`Este CEP não pertence a ${municipalityAddress.name}/${municipalityAddress.state}.`);
        return;
      }
    }
    const neighborhood = neighborhoodNames.length ? findNeighborhoodName(neighborhoodNames, found.neighborhood) : found.neighborhood;
    const fillStreet = found.address && (!values.address || values.address === filledStreet.current);
    if (fillStreet) filledStreet.current = found.address;
    onChange?.({
      // A typed street may already include a number and complement.
      address: fillStreet ? found.address : values.address,
      neighborhood: neighborhood || values.neighborhood,
      city: municipalityAddress?.name || found.city || values.city,
      state: municipalityAddress?.state || found.state || values.state,
    });
  }

  function hint(key: TutorField) {
    return issues[key] && <small id={`${fieldId}-${key}`} className="field-error-message">{issues[key]}</small>;
  }

  function field(key: TutorField, props: FieldProps) {
    const readOnly = !editable || readOnlyFields.includes(key);
    const required = !readOnly && requiredFields.includes(key);
    return <div className="tw:min-w-0">
      <ConfigField {...props} label={required ? <>{props.label}<span className="required-asterisk" aria-hidden="true">*</span></> : props.label}
        className="prm-field" value={values[key]} readOnly={readOnly} required={required}
        invalid={Boolean(issues[key])} aria-describedby={issues[key] ? `${fieldId}-${key}` : undefined} onChange={(value) => change(key, value)} />
      {hint(key)}
    </div>;
  }

  return <div className="tutor-fields">
    <div className="prm-section-block">
      <h3 className="prm-section-title">{title}</h3>
      <div className="two-column-fields">
        {field("name", { label: "Nome completo", autoComplete: "name", maxLength: nameMaxLength })}
        {field("cpf", { label: "CPF", inputMode: "numeric", maxLength: 14, placeholder: "000.000.000-00" })}
        {field("email", { label: "E-mail", type: "email", autoComplete: "email", maxLength: 254 })}
        {field("phone", { label: "Telefone", type: "tel", autoComplete: "tel", maxLength: 16, placeholder: "Celular com DDD" })}
      </div>
    </div>
    <div className="prm-section-block">
      <h3 className="prm-section-title">Endereço</h3>
      <div className="two-column-fields">
        {field("cep", { label: "CEP", inputMode: "numeric", autoComplete: "postal-code", maxLength: 9, placeholder: "00000-000" })}
        {field("state", { label: "UF", autoComplete: "address-level1", maxLength: 2 })}
      </div>
      {editable && cepMessage && <p className="cep-status" role="status">{cepMessage}</p>}
      {field("address", { label: "Endereço completo", autoComplete: "street-address", maxLength: 200, placeholder: "Rua, número e complemento" })}
      <div className="two-column-fields">
        {neighborhoodNames.length > 0 && onChange && !readOnlyFields.includes("neighborhood") ? <div className="tw:min-w-0">
          <label className={`prm-field ${configFieldStyle}`}>
            <span>Bairro</span>
            <select className={fieldControlStyle} data-ui-input="" value={selectedNeighborhood} disabled={disabled} required={requiredFields.includes("neighborhood")}
              aria-invalid={Boolean(issues.neighborhood)} aria-describedby={issues.neighborhood ? `${fieldId}-neighborhood` : undefined}
              onChange={(event) => change("neighborhood", event.target.value)}>
              <option value="">Selecione o bairro</option>
              {neighborhoodChoices(neighborhoodNames, selectedNeighborhood).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          {hint("neighborhood")}
        </div> : field("neighborhood", { label: "Bairro", maxLength: 120 })}
        {field("city", { label: "Cidade", autoComplete: "address-level2", maxLength: 120 })}
      </div>
    </div>
  </div>;
}
