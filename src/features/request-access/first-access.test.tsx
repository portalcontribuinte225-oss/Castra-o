import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NotificationChannel } from "../../../shared/notification-contract.js";
import { AccessStep, initialAccessState } from "./access-state";
import { FirstAccess } from "./first-access";

const hook = vi.hoisted(() => ({ state: undefined as Record<string, unknown> | undefined }));
vi.mock("./use-request-access", async (importOriginal) => {
  const { useRequestAccess } = await importOriginal<typeof import("./use-request-access")>();
  return { useRequestAccess: (municipalityId: string, cpf: string) => hook.state ?? useRequestAccess(municipalityId, cpf) };
});

function render(state: Record<string, unknown> = {}) {
  hook.state = { ...initialAccessState(), cpf: "52998224725", channel: NotificationChannel.EMAIL, clock: { retryIn: 0, expiresIn: 600 },
    availableChannels: { channels: Object.values(NotificationChannel), loading: false, error: "", retry: vi.fn() },
    send: vi.fn(), confirm: vi.fn(), createPassword: vi.fn(), edit: vi.fn(), correct: vi.fn(), ...state };
  return renderToStaticMarkup(<FirstAccess municipalityId="municipality-a" onSession={vi.fn()} onBack={vi.fn()} />);
}

describe("Primeiro acesso", () => {
  it("starts with the CPF already entered for tracking", () => {
    hook.state = undefined;
    const html = renderToStaticMarkup(<FirstAccess municipalityId="municipality-a" initialCpf="52998224725" onSession={vi.fn()} onBack={vi.fn()} />);
    expect(html).toContain('value="529.982.247-25"');
  });

  it("asks for CPF and only offers available channels", () => {
    const html = render();
    expect(html).toContain('aria-label="Primeiro acesso"');
    expect(html).toContain('value="529.982.247-25"');
    expect(html).toContain("Receber o código por");
    for (const label of ["E-mail", "WhatsApp", "SMS"]) expect(html).toContain(label);
    expect(html).not.toMatch(/protocolo|senha temporária/i);
    const smsOnly = render({ channel: NotificationChannel.SMS, availableChannels: { channels: [NotificationChannel.SMS], loading: false } });
    expect(smsOnly).toContain("SMS");
    expect(smsOnly).not.toContain("WhatsApp");
  });

  it("keeps sending unavailable while the channels load, fail or have no options", () => {
    const disabled = /<button(?=[^>]*type="submit")(?=[^>]*disabled="")[^>]*>Enviar código</;
    expect(render({ channel: "", availableChannels: { channels: [], loading: true } })).toMatch(disabled);
    const failed = render({ channel: "", availableChannels: { channels: [], error: "Canais indisponíveis." } });
    expect(failed).toContain("Canais indisponíveis.");
    expect(failed).toContain("Tentar novamente");
    const none = render({ channel: "", availableChannels: { channels: [] } });
    expect(none).toContain("Procure o atendimento do município.");
    expect(none).toMatch(disabled);
    expect(render({ clock: { retryIn: 42, expiresIn: 600 } })).toContain("Aguarde 42s");
  });

  it("confirms the code and handles expiration, without displaying the recipient", () => {
    const html = render({ step: AccessStep.CODE, channel: NotificationChannel.WHATSAPP });
    expect(html).toContain("por WhatsApp para o contato informado");
    expect(html).toContain("Confirmar código");
    expect(html).toContain("Reenviar código");
    expect(html).toContain("Corrigir dados");
    const expired = render({ step: AccessStep.CODE, clock: { retryIn: 0, expiresIn: 0 } });
    expect(expired).toContain("Código expirado");
  });

  it("after confirmation offers password creation or login, without showing requests", () => {
    const newAccount = render({ step: AccessStep.VERIFIED, token: "access-token" });
    expect(newAccount).toContain("Criar minha senha");
    expect(newAccount.match(/type="password"/g)?.length).toBe(2);
    const existing = render({ step: AccessStep.VERIFIED, token: "access-token", accountExists: true });
    expect(existing).toContain("Voltar para entrar");
    expect(existing).not.toContain('type="password"');
    expect(`${newAccount}${existing}`).not.toMatch(/Baixar requerimento|access-token|Protocolo/);
  });
});
