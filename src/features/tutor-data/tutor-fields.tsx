import { useEffect, useId, useRef, useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { ConfigField, configFieldStyle } from "../../components/ui";
import { fieldControlStyle } from "../../components/input";
import { formatCep, formatCpf, formatPhone, onlyDigits } from "../../utils";
import { lookupCep } from "../animal-services/cep-lookup";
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
  contactActions?: Partial<Record<"email" | "phone", ReactNode>>;
}

type FieldProps = Omit<ComponentProps<typeof ConfigField>, "className" | "onChange" | "readOnly" | "value">;

const masks: Partial<Record<TutorField, (value: string) => string>> = {
  cpf: formatCpf,
  phone: formatPhone,
  cep: formatCep,
  state: (value) => value.replace(/[^a-zA-Z]/g, "").slice(0, 2).toUpperCase(),
};

export function TutorFields({ values, onChange, title = "Dados do tutor", nameMaxLength = 160, disabled = false, readOnlyFields = [],
  requiredFields = [], neighborhoodNames = [], issues = {}, contactActions }: TutorFieldsProps) {
  const fieldId = useId();
  const generation = useRef(0);
  const filledStreet = useRef("");
  const [cepStatus, setCepStatus] = useState("");
  const editable = Boolean(onChange) && !disabled;
  const selectedNeighborhood = findNeighborhoodName(neighborhoodNames, values.neighborhood) || values.neighborhood;
  // Ignore an address lookup after the form was locked, replaced, or closed.
  useEffect(() => {
    filledStreet.current = "";
    setCepStatus("");
    return () => { generation.current += 1; };
  }, [editable]);

  function change(key: TutorField, text: string) {
    if (!editable || readOnlyFields.includes(key)) return;
    const value = masks[key]?.(text) ?? text;
    onChange?.({ [key]: value });
    if (key === "cep") void findAddress(value);
    else if (["address", "neighborhood", "city", "state"].includes(key)) {
      generation.current += 1;
      setCepStatus("");
    }
  }

  async function findAddress(cep: string) {
    const attempt = ++generation.current;
    setCepStatus("");
    if (onlyDigits(cep).length !== 8) return;
    setCepStatus("Buscando endereço...");
    const found = await lookupCep(cep);
    if (attempt !== generation.current) return;
    if (!found) { setCepStatus("Preencha o endereço manualmente."); return; }
    const neighborhood = neighborhoodNames.length ? findNeighborhoodName(neighborhoodNames, found.neighborhood) : found.neighborhood;
    const fillStreet = found.address && (!values.address || values.address === filledStreet.current);
    if (fillStreet) filledStreet.current = found.address;
    onChange?.({
      // A typed street may already include a number and complement.
      address: fillStreet ? found.address : values.address,
      neighborhood: neighborhood || values.neighborhood,
      city: found.city || values.city,
      state: found.state || values.state,
    });
    setCepStatus("Confira o endereço e complete com o número.");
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
      {(key === "email" || key === "phone") && contactActions?.[key]}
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
      {editable && cepStatus && <p className="cep-status" role="status">{cepStatus}</p>}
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
