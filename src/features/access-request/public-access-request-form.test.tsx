import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { accessRequestAddressIssues, normalizeAccessRequestAddress } from "../../../shared/access-request-address-contract.js";
import { PublicAccessRequestForm, accessRequestIssues, accessRequestPayload } from "./public-access-request-form";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, useState: vi.fn(actual.useState) };
});

const MUNICIPALITY = "municipality-a";
const neighborhoods = [{ name: "Centro", municipalityId: MUNICIPALITY }, { name: "Liri", municipalityId: MUNICIPALITY }];
const filled = {
  requesterType: "ONG", organizationName: "ONG Patas", organizationCnpj: "", responsibleName: "Maria Silva",
  responsibleCpf: "", email: "maria@example.com", phone: "(48) 99999-1234",
  cep: "88801-600", number: "88", state: "SC", address: "Rua Ararangua", neighborhood: "Centro", city: "Criciuma",
};

function html(requesterType?: string) {
  if (requesterType) vi.mocked(useState).mockReturnValueOnce([{ ...filled, requesterType }, vi.fn()]);
  return renderToStaticMarkup(<PublicAccessRequestForm municipalityId={MUNICIPALITY} neighborhoods={neighborhoods} onSubmit={vi.fn()} />);
}

describe("the credentialing form", () => {
  it("starts with both types unselected and asks the user to choose", () => {
    const markup = html();
    expect(markup.match(/aria-pressed="false"/g)).toHaveLength(2);
    expect(markup).not.toMatch(/aria-pressed="true"|form-sub-card-title|type="submit"/);
  });

  it("groups an ONG's identity and contact fields in Dados before Endereço", () => {
    const markup = html("ONG");
    const titles = [...markup.matchAll(/class="form-sub-card-title">([^<]+)</g)].map((match) => match[1]);
    expect(titles).toEqual(["Dados", "Endereço"]);
    for (const label of ["Nome da organização", "CNPJ", "Nome do responsável", "CPF", "E-mail", "Telefone"]) {
      expect(markup.slice(0, markup.indexOf('form-sub-card-title">Endereço'))).toContain(`aria-label="${label}"`);
    }
    expect(markup).not.toContain("CPF / CNPJ");
  });

  it("uses only the person's fields for a protector", () => {
    const markup = html("PROTETOR");
    expect(markup).toContain('aria-label="Nome completo"');
    expect(markup).toContain('aria-label="CPF"');
    expect(markup).not.toMatch(/aria-label="CNPJ"|aria-label="Nome da organização"/);
  });

  it("asks for the same address as the tutor's, with the municipality's neighborhoods, and no longer has loose city and UF fields", () => {
    const markup = html("ONG");
    for (const label of ["CEP", "Número", "UF", "Endereço", "Bairro", "Cidade"]) expect(markup).toContain(`aria-label="${label}"`);
    expect(markup).toMatch(/<select[^>]*aria-label="Bairro"/);
    expect(markup).toContain(">Centro</option>");
    expect(markup.match(/aria-label="Cidade"/g)).toHaveLength(1);
    expect(markup.match(/aria-label="UF"/g)).toHaveLength(1);
  });

  it("marks only the responsible and the e-mail as required, in their titles, never in the hints", () => {
    const markup = html("ONG");
    expect(markup).toContain('>Nome do responsável<span class="required-asterisk">*</span></span>');
    expect(markup).toContain('>E-mail<span class="required-asterisk">*</span></span>');
    expect(markup.match(/required-asterisk/g)).toHaveLength(2);
    expect(markup).not.toMatch(/placeholder="[^"]*\*/);
    expect(markup).toContain("novalidate");
  });

  it("places the send button on the right", () => {
    expect(html("ONG")).toMatch(/<button[^>]*type="submit"[^>]*class="[^"]*tw:justify-self-end[^"]*"/);
  });
});

describe("what the credentialing form checks", () => {
  it("requires an explicit type, the responsible and a valid e-mail", () => {
    const blank = accessRequestIssues({ ...filled, requesterType: "", responsibleName: " ", email: "", phone: "", cep: "", state: "", address: "", number: "", neighborhood: "", city: "" });
    expect(blank.requesterType).toBe("Escolha o tipo de solicitante.");
    expect(blank.responsibleName).toBe("Informe o nome do responsável.");
    expect(blank.email).toBe("Informe o e-mail para contato.");
    expect(Object.entries(blank).filter(([, issue]) => issue).map(([field]) => field)).toEqual(["requesterType", "responsibleName", "email"]);
    expect(accessRequestIssues({ ...filled, email: "not-an-email" }).email).toBe("Informe um e-mail válido.");
    expect(Object.values(accessRequestIssues(filled)).some(Boolean)).toBe(false);
  });

  it("validates the two documents individually along with phone and address", () => {
    const issues = accessRequestIssues({ ...filled, phone: "123", responsibleCpf: "111.111.111-11", organizationCnpj: "12.ABC.345/01DE-36", cep: "8880", state: "S" });
    expect(issues.phone).toBe("Informe o celular completo, com DDD e o 9: (00) 00000-0000.");
    expect(issues.responsibleCpf).toBe("Informe um CPF válido.");
    expect(issues.organizationCnpj).toBe("Informe um CNPJ válido.");
    expect(issues.cep).toBe("Informe um CEP com 8 dígitos.");
    expect(issues.state).toBe("Informe a UF com 2 letras.");
    expect(accessRequestIssues({ ...filled, responsibleCpf: "Matrícula 12" }).responsibleCpf).toBe("Informe um CPF válido.");
    for (const organizationCnpj of ["12.ABC.345/01DE-35", "04.252.011/0001-10"]) {
      expect(accessRequestIssues({ ...filled, responsibleCpf: "529.982.247-25", organizationCnpj }).organizationCnpj).toBe("");
    }
  });

  it("keeps the common fields and omits the organization after switching to protector", () => {
    const ong = { ...filled, responsibleCpf: "529.982.247-25", organizationCnpj: "12.ABC.345/01DE-35" };
    expect(accessRequestPayload(ong, MUNICIPALITY)).toMatchObject({
      organization_cnpj: ong.organizationCnpj, responsible_cpf: ong.responsibleCpf, organization_name: ong.organizationName,
    });
    const protector = accessRequestPayload({ ...ong, requesterType: "PROTETOR" }, MUNICIPALITY);
    expect(protector).toMatchObject({ requester_type: "PROTETOR", responsible_cpf: ong.responsibleCpf, email: ong.email });
    expect(protector).not.toHaveProperty("organization_name");
    expect(protector).not.toHaveProperty("organization_cnpj");
  });

  it("stores the address trimmed, with the CEP as 00000-000 and the UF in capitals", () => {
    expect(normalizeAccessRequestAddress({ cep: "88801600", number: " 88 ", state: "sc", address: " Rua A ", neighborhood: " Centro ", city: " Criciuma " }))
      .toEqual({ cep: "88801-600", number: "88", state: "SC", address: "Rua A", neighborhood: "Centro", city: "Criciuma" });
    expect(accessRequestAddressIssues({ address: "x".repeat(201) }).address).toBe("Endereço muito longo.");
  });
});
