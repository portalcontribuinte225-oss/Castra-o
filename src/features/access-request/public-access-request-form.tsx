import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Building2, CheckCircle2, HeartHandshake, Shield } from "lucide-react";
import { AccessRequesterType } from "../../../shared/access-request-contract.js";
import { accessRequestAddressIssues } from "../../../shared/access-request-address-contract.js";
import { formatCnpj, isValidCnpj } from "../../../shared/cnpj-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { accessRequesterTypes } from "../../domain";
import type { AnyRecord } from "../../types";
import { formatCep, formatCpf, formatPhone, isValidCpf } from "../../utils";
import { isMobilePhone, MOBILE_PHONE_MESSAGE } from "../../../shared/phone-contract.js";
import { AddressFields } from "../address/address-fields";
import type { AddressValues } from "../address/address-fields";
import { useCepLookup } from "../address/use-cep-lookup";
import { neighborhoodNames } from "../neighborhoods/neighborhoods";
import { RequestTextField } from "../request-steps/request-text-field";
import { ApiError } from "../../api";

const EMPTY_FORM = {
  requesterType: "",
  organizationName: "",
  organizationCnpj: "",
  responsibleName: "",
  responsibleCpf: "",
  email: "",
  phone: "",
  cep: "",
  number: "",
  state: "",
  address: "",
  neighborhood: "",
  city: "",
};
type AccessRequestForm = typeof EMPTY_FORM;
const apiFields: Partial<Record<string, keyof AccessRequestForm>> = {
  requester_type: "requesterType", responsible_name: "responsibleName", responsible_cpf: "responsibleCpf", organization_cnpj: "organizationCnpj",
  email: "email", phone: "phone", cep: "cep", address_number: "number", address: "address", neighborhood: "neighborhood", city: "city", state: "state",
};
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function accessRequestIssues(form: AccessRequestForm) {
  const email = form.email.trim();
  const cpf = form.responsibleCpf.trim();
  const cnpj = form.organizationCnpj.trim();
  return {
    requesterType: accessRequesterTypes.some(({ id }) => id === form.requesterType) ? "" : "Escolha o tipo de solicitante.",
    responsibleName: form.responsibleName.trim() ? "" : "Informe o nome do responsável.",
    email: !email ? "Informe o e-mail para contato." : email.length > 254 || !EMAIL_PATTERN.test(email) ? "Informe um e-mail válido." : "",
    phone: form.phone.trim() && !isMobilePhone(form.phone) ? MOBILE_PHONE_MESSAGE : "",
    responsibleCpf: cpf && (!/^[\d.\s-]+$/.test(cpf) || !isValidCpf(cpf)) ? "Informe um CPF válido." : "",
    organizationCnpj: form.requesterType === AccessRequesterType.ONG && cnpj && !isValidCnpj(cnpj) ? "Informe um CNPJ válido." : "",
    ...accessRequestAddressIssues(form),
  };
}

export function accessRequestPayload(form: AccessRequestForm, municipalityId: string) {
  return {
    requester_type: form.requesterType,
    ...(form.requesterType === AccessRequesterType.ONG && {
      organization_name: form.organizationName,
      organization_cnpj: form.organizationCnpj,
    }),
    responsible_name: form.responsibleName,
    responsible_cpf: form.responsibleCpf,
    email: form.email,
    phone: form.phone,
    cep: form.cep,
    address: form.address,
    address_number: form.number,
    neighborhood: form.neighborhood,
    city: form.city,
    state: form.state,
    municipality_id: municipalityId,
  };
}

interface PublicAccessRequestFormProps {
  municipalityId: string;
  // The neighborhoods of every municipality the public page knows; the address offers those of the selected one.
  neighborhoods: AnyRecord[];
  onSubmit: (payload: AnyRecord) => Promise<{ protocol: string }>;
}

// The credentialing request of an ONG or an animal protector: who is responsible, where they are and how to reach them.
export function PublicAccessRequestForm({ municipalityId, neighborhoods, onSubmit }: PublicAccessRequestFormProps) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState<{ name: keyof AccessRequestForm; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [protocol, setProtocol] = useState("");
  const { cancelLookup, searchCep } = useCepLookup(!saving && !protocol, municipalityId);
  const submitting = useRef(false);
  const isOng = form.requesterType === AccessRequesterType.ONG;
  const issues = accessRequestIssues(form);
  const shown = (field: keyof typeof issues) => (showErrors && issues[field]) || (fieldError?.name === field ? fieldError.message : undefined);

  function patch(field: keyof AccessRequestForm, value: string) {
    if (fieldError?.name === field) setFieldError(null);
    setForm((current) => ({ ...current, [field]: value }));
  }

  function changeAddressField(field: keyof AddressValues, value: string) {
    if (field !== "number") cancelLookup();
    patch(field, value);
  }

  function changeCep(value: string) {
    const cep = formatCep(value);
    patch("cep", cep);
    void searchCep(cep, (location) => {
      setForm((current) => ({
        ...current,
        address: location.address || current.address,
        neighborhood: location.neighborhood || current.neighborhood,
        city: location.city || current.city,
        state: location.state || current.state,
      }));
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setShowErrors(true);
    if (Object.values(issues).some(Boolean)) return;
    cancelLookup();
    submitting.current = true;
    setSaving(true);
    setError("");
    setFieldError(null);
    try {
      const created = await onSubmit(accessRequestPayload(form, municipalityId));
      setProtocol(created.protocol);
    } catch (failure) {
      const details = failure instanceof ApiError ? failure.details as { field?: string } | undefined : undefined;
      const field = details?.field && Object.prototype.hasOwnProperty.call(apiFields, details.field) ? apiFields[details.field] : undefined;
      if (field && failure instanceof ApiError) setFieldError({ name: field, message: failure.message });
      else setError(failure instanceof Error && failure.message ? failure.message : "Não foi possível enviar a solicitação.");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  if (protocol) {
    return (
      <Card className="tw:p-4 tw:sm:p-6">
        <div className="tw:grid tw:min-h-48 tw:content-center tw:justify-items-center tw:gap-2 tw:text-center" role="status">
          <CheckCircle2 size={38} strokeWidth={1.5} className="tw:text-ui-accent" aria-hidden="true" />
          <h3 className="tw:m-0 tw:text-lg tw:font-semibold">Solicitação enviada!</h3>
          <strong>Protocolo #{protocol}</strong>
          <p className="tw:m-0 tw:text-ui-text">Um usuário interno vai analisar o pedido e liberar o acesso se estiver tudo certo.</p>
        </div>
      </Card>
    );
  }

  return (
    <Card className="tw:p-4 tw:sm:p-6">
      <form className="tw:grid tw:gap-4" aria-label="Solicitar credenciamento" aria-busy={saving} noValidate onSubmit={submit}>
        <div className="tw:flex tw:items-center tw:gap-3">
          <span className="tw:inline-flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-[10px] tw:bg-ui-accent-soft tw:text-ui-accent"><Shield size={18} aria-hidden="true" /></span>
          <div>
            <h3 className="tw:m-0 tw:text-base tw:font-semibold">Solicitar credenciamento</h3>
            <p className="tw:m-0 tw:text-sm tw:text-ui-text">Acesso ao sistema para ONGs e protetores independentes.</p>
          </div>
        </div>

        <div className="tw:grid tw:gap-2 tw:sm:grid-cols-2" role="group" aria-label="Tipo de solicitante">
          {accessRequesterTypes.map((type) => (
            <Card
              as="button"
              key={type.id}
              aria-pressed={form.requesterType === type.id}
              className="tw:flex tw:enabled:cursor-pointer tw:flex-col tw:items-start tw:gap-1 tw:px-3.5 tw:py-3 tw:text-left tw:enabled:hover:border-ui-accent tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent"
              disabled={saving}
              onClick={() => patch("requesterType", type.id)}
            >
              <span className="tw:inline-flex tw:size-8 tw:items-center tw:justify-center tw:rounded-lg tw:bg-ui-accent-soft tw:text-ui-accent">
                {type.id === AccessRequesterType.ONG ? <Building2 size={17} aria-hidden="true" /> : <HeartHandshake size={17} aria-hidden="true" />}
              </span>
              <span className="tw:text-sm tw:font-semibold tw:text-ui-ink">{type.label}</span>
              <span className="tw:text-xs tw:text-ui-text">{type.sector}</span>
            </Card>
          ))}
        </div>

        {form.requesterType && <>
          <Card className="form-sub-card">
            <span className="form-sub-card-title">Dados</span>
            <div className="two-column-fields">
              {isOng && <>
                <RequestTextField label="Nome da organização" type="text" value={form.organizationName} onChange={(event) => patch("organizationName", event.target.value)} autoComplete="organization" disabled={saving} />
                <RequestTextField label="CNPJ" type="text" autoCapitalize="characters" value={form.organizationCnpj}
                  error={shown("organizationCnpj")} onChange={(event) => patch("organizationCnpj", formatCnpj(event.target.value))} disabled={saving} />
              </>}
              <RequestTextField label={isOng ? "Nome do responsável" : "Nome completo"} required type="text" value={form.responsibleName}
                error={shown("responsibleName")} onChange={(event) => patch("responsibleName", event.target.value)} autoComplete="name" disabled={saving} />
              <RequestTextField label="CPF" type="text" inputMode="numeric" value={form.responsibleCpf}
                error={shown("responsibleCpf")} onChange={(event) => patch("responsibleCpf", formatCpf(event.target.value))} disabled={saving} />
              <RequestTextField label="E-mail" required type="email" placeholder="E-mail para contato" value={form.email} error={shown("email")} onChange={(event) => patch("email", event.target.value)} autoComplete="email" disabled={saving} />
              <RequestTextField label="Telefone" type="tel" placeholder="(00) 00000-0000" value={form.phone} error={shown("phone")} onChange={(event) => patch("phone", formatPhone(event.target.value))} autoComplete="tel" disabled={saving} />
            </div>
          </Card>

          <Card className="form-sub-card">
            <span className="form-sub-card-title">Endereço</span>
            <AddressFields
              values={form}
              neighborhoodNames={neighborhoodNames(neighborhoods, municipalityId)}
              issues={showErrors ? issues : {}}
              onField={changeAddressField}
              onCepChange={changeCep}
              onStateChange={(value) => changeAddressField("state", value.replace(/[^a-z]/gi, "").slice(0, 2).toUpperCase())}
            />
          </Card>

          {error && <p className="form-error" role="alert">{error}</p>}

          <Button className="tw:justify-self-end tw:max-sm:w-full" type="submit" disabled={saving}>
            <Shield size={14} aria-hidden="true" />
            {saving ? "Enviando solicitação..." : "Enviar solicitação"}
          </Button>
        </>}
      </form>
    </Card>
  );
}
