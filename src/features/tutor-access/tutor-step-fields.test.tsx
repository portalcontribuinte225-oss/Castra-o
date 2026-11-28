import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MOBILE_PHONE_MESSAGE } from "../../../shared/phone-contract.js";
import { TutorStepFields } from "./tutor-step-fields";
import type { TutorStepData } from "./tutor-step-fields";
import { RegistrationContactFields } from "./registration-contact-fields";
import { registrationContactIssues } from "../tutor-data/tutor-data";

const data: TutorStepData = {
  tutor: "Maria Silva", cpf: "529.982.247-25", cep: "88801-600", state: "SC", address: "Rua Ararangua, 88",
  neighborhood: "Centro", city: "Criciuma", latitude: "", longitude: "", email: "", phone: "",
};
const noop = vi.fn();
const props = { data, identityRequired: false, nameInvalid: false, nameIssue: "", cpfInvalid: false, neighborhoodNames: ["Centro", "Liri"], showErrors: false, onChange: noop };
const html = (overrides: Partial<React.ComponentProps<typeof TutorStepFields>> = {}) => renderToStaticMarkup(<TutorStepFields {...props} {...overrides} />);

describe("the mobile in the registration contact", () => {
  it("is required and must be a complete mobile, while the e-mail stays optional but must be valid", () => {
    expect(registrationContactIssues("", "").phone).toBe(MOBILE_PHONE_MESSAGE);
    expect(registrationContactIssues("", "").email).toBe("");
    for (const phone of ["(48) 3333-4444", "(48) 8999-1234", "(48) 99999-12", "123", "abc"]) expect(registrationContactIssues("", phone).phone, phone).toBe(MOBILE_PHONE_MESSAGE);
    for (const phone of ["(48) 99999-1234", "48999991234"]) expect(registrationContactIssues("", phone).phone, phone).toBe("");
    expect(registrationContactIssues("not-an-email", "(48) 99999-1234").email).toBe("Informe um e-mail válido.");
    expect(registrationContactIssues("tutor@example.com", "(48) 99999-1234")).toEqual({ email: "", phone: "" });
    expect(registrationContactIssues("bad", "", false)).toEqual({ email: "", phone: "" });
  });
});

describe("the Tutor step", () => {
  it("uses the common tutor field order and shows the number in the full address", () => {
    const markup = html();
    const order = ["Dados do tutor", "Nome completo", "CPF", "E-mail", "Telefone", "Endereço</h3>", "CEP", "UF", "Endereço completo", "Bairro", "Cidade"].map((text) => markup.indexOf(text));
    expect(order.every((position) => position >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const value of ["Maria Silva", "529.982.247-25", "88801-600", "Rua Ararangua, 88", "Criciuma"]) expect(markup).toContain(value);
    expect(markup).not.toContain(">Número</span>");
  });

  it("asks for the mobile as required and the e-mail as optional, and no longer calls the whole contact optional", () => {
    const markup = html();
    expect(markup).toContain('>Telefone<span class="required-asterisk" aria-hidden="true">*</span></span>');
    expect(markup).toMatch(/<input(?=[^>]*required="")(?=[^>]*type="tel")/);
    expect(markup).not.toMatch(/<input(?=[^>]*required="")(?=[^>]*type="email")/);
  });

  it("marks the name and the CPF as required in their titles only when the tutor is identified, never in the hints", () => {
    const required = html({ identityRequired: true });
    expect(required).toContain('>Nome completo<span class="required-asterisk" aria-hidden="true">*</span></span>');
    expect(required).toContain('>CPF<span class="required-asterisk" aria-hidden="true">*</span></span>');
    expect(required).toMatch(/Nome completo[^<]*<span[^>]*>\*<\/span><\/span><input[^>]*required=""/);
    expect(html()).toContain(">Nome completo</span>"); expect(html()).toContain(">CPF</span>");
    for (const markup of [required, html()]) expect(markup).not.toMatch(/placeholder="[^"]*\*/);
  });

  it("shows the contact errors only after an attempt, and the name and CPF errors when they are invalid", () => {
    expect(html()).not.toContain(MOBILE_PHONE_MESSAGE);
    expect(html({ showErrors: true })).toContain(MOBILE_PHONE_MESSAGE);
    expect(html({ showErrors: true, data: { ...data, phone: "(48) 99999-1234" } })).not.toContain(MOBILE_PHONE_MESSAGE);
    expect(html({ showErrors: true, data: { ...data, email: "bad", phone: "(48) 99999-1234" } })).toContain("Informe um e-mail válido.");
    const invalid = html({ nameInvalid: true, nameIssue: "Informe o nome completo.", cpfInvalid: true });
    expect(invalid).toContain("Informe o nome completo."); expect(invalid).toContain("Informe um CPF válido.");
    expect(html()).not.toContain("field-error-message");
  });

  it("offers the registered neighborhoods as a list, and free text when there are none", () => {
    expect(html()).toMatch(/<span>Bairro<\/span><select\b/);
    expect(html({ neighborhoodNames: [] })).toMatch(/<span>Bairro<\/span><input\b/);
  });

  it("shows the registered place when there is one", () => {
    expect(html()).not.toContain("Localização registrada");
    expect(html({ data: { ...data, latitude: "-28.6", longitude: "-49.3" } })).toContain("Localização registrada: -28.6, -49.3.");
  });

  it("uses the shared input with its accessible label in the same step for staff and tutors", () => {
    const markup = html();
    expect(markup).toMatch(/>Telefone<span[^>]*>\*<\/span><\/span><input(?=[^>]*data-ui-input)(?=[^>]*type="tel")/);
    expect(markup).not.toContain("cadunico-row"); expect(markup).not.toContain("Se aplica"); expect(markup).not.toContain("Identificação");
    expect(markup).not.toContain("CadÚnico"); expect(markup).not.toContain("cadunico-square-toggle");
  });
});

describe("the contacts for the notices of an animal without a tutor", () => {
  it("require neither contact by itself, but each one given must be valid", () => {
    expect(registrationContactIssues("", "", true, false)).toEqual({ email: "", phone: "" });
    expect(registrationContactIssues("tutor@example.com", "", true, false)).toEqual({ email: "", phone: "" });
    expect(registrationContactIssues("", "(48) 99999-1234", true, false)).toEqual({ email: "", phone: "" });
    expect(registrationContactIssues("bad", "123", true, false)).toEqual({ email: "Informe um e-mail válido.", phone: MOBILE_PHONE_MESSAGE });
  });

  it("are asked as contacts for the notices, with neither marked as required", () => {
    const markup = renderToStaticMarkup(<RegistrationContactFields email="" phone="" onEmailChange={noop} onPhoneChange={noop} showErrors />);
    expect(markup).toContain("Contato para os avisos");
    expect(markup).toMatch(/<span[^>]*>E-mail<\/span>/);
    expect(markup).toMatch(/<span[^>]*>Celular<\/span>/);
    expect(markup).not.toContain('required=""');
    expect(markup).not.toContain('aria-invalid="true"');
    expect(markup).not.toContain("aria-describedby");
  });

  it("links each invalid contact to its own error message", () => {
    const markup = renderToStaticMarkup(<RegistrationContactFields email="bad" phone="123" onEmailChange={noop} onPhoneChange={noop} showErrors />);
    const errors = [...markup.matchAll(/<input[^>]*aria-invalid="true" aria-describedby="([^"]+)"[^>]*\/><small id="([^"]+)"[^>]*>([^<]+)<\/small>/g)];
    expect(errors.map(([, , , message]) => message)).toEqual(["Informe um e-mail válido.", MOBILE_PHONE_MESSAGE]);
    expect(errors.every(([, descriptionId, messageId]) => descriptionId === messageId)).toBe(true);
    expect(errors[0][1]).not.toBe(errors[1][1]);
  });
});
