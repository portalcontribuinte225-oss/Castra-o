import { MOBILE_PHONE_MESSAGE, isMobilePhone } from "../../../shared/phone-contract.js";
import { formatCep, formatCpf, formatPhone, isValidCpf, onlyDigits } from "../../utils";

export interface TutorFieldsValues {
  name: string;
  cpf: string;
  email: string;
  phone: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  cep: string;
}

// The request's tutor or the contact details when the request has no identified tutor.
export interface TutorData extends TutorFieldsValues {
  id: string | null;
  hasAccess: boolean;
  contactOnly?: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  version?: number;
}

// What the staff edits. An empty password keeps the current one.
export interface TutorForm extends TutorFieldsValues {
  password: string;
}

export type TutorField = keyof TutorFieldsValues;
export type TutorDetails = Omit<TutorFieldsValues, "cpf" | "email" | "phone">;

export const MIN_TUTOR_PASSWORD_LENGTH = 6;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function tutorFieldValues(tutor: TutorFieldsValues): TutorFieldsValues {
  return {
    name: tutor.name || "", cpf: formatCpf(tutor.cpf || ""), email: tutor.email || "", phone: formatPhone(tutor.phone || ""), address: tutor.address || "",
    neighborhood: tutor.neighborhood || "", city: tutor.city || "", state: tutor.state || "", cep: formatCep(tutor.cep || ""),
  };
}

export function formFromTutor(tutor: TutorData): TutorForm {
  return { ...tutorFieldValues(tutor), password: "" };
}

export function tutorDetailsIssues(form: TutorFieldsValues, nameRequired = true): Partial<Record<TutorField, string>> {
  const issues: Partial<Record<TutorField, string>> = {};
  const name = form.name.trim();
  if ((nameRequired || name) && name.length < 2) issues.name = "Informe o nome do tutor.";
  const cep = onlyDigits(form.cep);
  if (cep && cep.length !== 8) issues.cep = "Informe um CEP com 8 dígitos.";
  if (form.state.trim() && !/^[A-Za-z]{2}$/.test(form.state.trim())) issues.state = "Informe a UF com duas letras.";
  return issues;
}

export function registrationContactIssues(email: string, phone: string, active = true, phoneRequired = true) {
  if (!active) return { email: "", phone: "" };
  return {
    email: email && (email.trim().length > 254 || !EMAIL_PATTERN.test(email.trim())) ? "Informe um e-mail válido." : "",
    phone: (phoneRequired || phone.trim()) && !isMobilePhone(phone) ? MOBILE_PHONE_MESSAGE : "",
  };
}

// The same rules the server applies, so the staff sees the problem before saving.
export function tutorFormIssues(form: TutorForm, contactOnly = false): Partial<Record<keyof TutorForm, string>> {
  const issues: Partial<Record<keyof TutorForm, string>> = tutorDetailsIssues(form, !contactOnly);
  if (contactOnly && form.cpf.trim() && !isValidCpf(form.cpf)) issues.cpf = "Informe um CPF válido.";
  const { email, phone } = registrationContactIssues(form.email.trim(), form.phone, true, !contactOnly);
  if (email) issues.email = email;
  if (phone) issues.phone = phone;
  if (form.password && Array.from(form.password).length < MIN_TUTOR_PASSWORD_LENGTH) issues.password = `A senha deve ter pelo menos ${MIN_TUTOR_PASSWORD_LENGTH} caracteres.`;
  return issues;
}

// Whether the form differs from what is saved (a typed password always counts as a change).
export function hasTutorChanges(tutor: TutorData, form: TutorForm): boolean {
  const saved = formFromTutor(tutor);
  return form.password !== "" || (Object.keys(saved) as Array<keyof TutorForm>).some((key) => key !== "password" && form[key].trim() !== saved[key].trim());
}

export function tutorDetailsPayload(form: TutorFieldsValues): TutorDetails {
  return {
    name: form.name.trim(), address: form.address.trim(),
    neighborhood: form.neighborhood.trim(), city: form.city.trim(), state: form.state.trim().toUpperCase(), cep: onlyDigits(form.cep),
  };
}

// The body of the request: digits only for the contacts and the CEP, the UF in capitals.
export function tutorPayload(form: TutorForm, contactOnly = false): Record<string, string> {
  return {
    ...tutorDetailsPayload(form), email: form.email.trim(), phone: onlyDigits(form.phone),
    ...(contactOnly ? { cpf: onlyDigits(form.cpf) } : {}),
    ...(form.password ? { password: form.password } : {}),
  };
}
