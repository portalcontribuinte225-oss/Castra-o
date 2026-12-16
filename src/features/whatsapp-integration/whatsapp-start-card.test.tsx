import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WhatsappStartCard } from "./whatsapp-start-card";
import type { useWhatsappStart } from "./use-whatsapp-start";

type Start = ReturnType<typeof useWhatsappStart>;
const noop = () => undefined;

function start(overrides: Partial<Start> = {}): Start {
  return {
    enabled: false, setEnabled: noop, flowId: "1521121836500658", setFlowId: noop, validFlowId: true, savableFlowId: true, changed: false,
    saving: false, saveStatus: "",
    save: async () => undefined, check: null, checkError: "", checking: false, registering: false, publishing: false, publish: async () => undefined, verify: async () => undefined,
    registerKey: async () => undefined, ...overrides,
  };
}

const card = (overrides: Partial<Start> = {}, ready = true) => renderToStaticMarkup(<WhatsappStartCard start={start(overrides)} ready={ready} />);

describe("WhatsappStartCard", () => {
  it("offers the switch, the Flow id, saving only when something changed, and the verification", () => {
    const html = card();
    expect(html).toContain("START e formulário");
    expect(html).toContain("Desligado");
    expect(html).toContain('value="1521121836500658"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Salvar<\/button>/);
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>Verificar Flow<\/button>/);
    expect(card({ changed: true, enabled: true })).toMatch(/<button(?![^>]*disabled)[^>]*>Salvar<\/button>/);
  });

  it("turns the START on without a Flow, but verifies only a Flow id", () => {
    const html = card({ flowId: "", validFlowId: false, savableFlowId: true, changed: true, enabled: true });
    expect(html).toContain("ID do Flow (opcional)");
    expect(html).toContain("sem ele, a pessoa recebe o link do portal");
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>Salvar<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Verificar Flow<\/button>/);
  });

  it("does not save or verify an invalid Flow id", () => {
    const html = card({ flowId: "12", validFlowId: false, savableFlowId: false, changed: true, enabled: true });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Salvar<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Verificar Flow<\/button>/);
  });

  it("lists each line of the verification, and offers registering the key only when the number needs it", () => {
    const check = { items: [
      { check: "server", ok: true, message: "O App Secret e a chave privada do Flow estão no servidor." },
      { check: "number_key", ok: false, message: "O número ainda não tem chave. Cadastre a chave no número." },
      { check: "flow", ok: null, message: "Não foi possível consultar." },
    ], canRegisterKey: true };
    const html = card({ check });
    expect(html).toContain("Certo: </span>O App Secret");
    expect(html).toContain("Corrigir: </span>O número ainda não tem chave");
    expect(html).toContain("Não conferido: </span>Não foi possível consultar.");
    expect(html).toContain("Cadastrar a chave no número");
    expect(card({ check: { ...check, canRegisterKey: false } })).not.toContain("Cadastrar a chave no número");
  });
});
