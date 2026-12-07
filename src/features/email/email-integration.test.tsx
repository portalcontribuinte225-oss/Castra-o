import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EmailImageStatus } from "../../../shared/email-contract.js";
import { emailUses } from "../../../shared/email-uses-contract.js";
import { ContractState } from "../../../shared/message-quota-contract.js";
import { useMessageContract, type MessageContract } from "../message-contract/use-message-contract";
import { EmailIntegrationTab } from "./email-integration-tab";
import type { EmailIdentitySummary, EmailPreview, EmailSettings, EmailUseRow } from "./email-integration-types";
import { EmailPreviewModal } from "./email-preview-modal";
import { useEmailSettings } from "./use-email-settings";

vi.mock("./use-email-settings", () => ({ useEmailSettings: vi.fn() }));
vi.mock("../message-contract/use-message-contract", () => ({ useMessageContract: vi.fn() }));

const noop = vi.fn();
const ACTIVE_USES = 3;
const preview: EmailPreview = {
  subject: "Recebemos sua solicitação", title: "Solicitação registrada", greeting: "Olá, Maria.",
  paragraphs: ["Recebemos sua solicitação.", "Ela está em análise."], details: [{ label: "Protocolo", value: "000123/2026" }], code: "", actionLabel: "Acompanhar solicitação",
};
const rows: EmailUseRow[] = emailUses.map((use, index) => ({ key: use.key, kind: use.kind, label: use.label, active: index < ACTIVE_USES, preview }));
const town: EmailIdentitySummary = {
  name: "Test Town", departmentName: "Animal Department", senderName: "Animal Department", contact: "(48) 3000-0000", email: "town@example.test",
  brasao: EmailImageStatus.READY, departmentLogo: EmailImageStatus.READY,
};
const settingsOf = (overrides: Partial<EmailSettings> = {}): EmailSettings => ({ integrated: true, municipal: true, uses: rows, identity: town, ...overrides });
const emailState = (settings: EmailSettings | null, overrides = {}) => ({
  settings, loading: false, saving: false, error: "", ready: Boolean(settings), retry: noop, toggle: noop, ...overrides,
});

const contractState: MessageContract = {
  settings: { plan: "500", contractStart: "", contractEnd: "2026-12-31" }, setSettings: noop, saveStatus: "", saveOk: false,
  ready: true, loadFailed: false, retry: noop, saving: false, contractOn: true, canTurnOn: true, setActive: noop,
  live: { plan: 500, used: 12, contractStart: null, contractEnd: "2026-12-31", state: ContractState.IN_FORCE },
};
const tab = (props: Partial<React.ComponentProps<typeof EmailIntegrationTab>> = {}) => renderToStaticMarkup(
  <EmailIntegrationTab municipalityId="municipality-a" master canManage {...props} />,
);
const on = (html: string) => (html.match(/aria-checked="true"/g) || []).length;
const LOCK = /aria-label="Liga quando a conta de e-mail estiver integrada\."/g;

beforeEach(() => {
  vi.mocked(useEmailSettings).mockReturnValue(emailState(settingsOf()));
  vi.mocked(useMessageContract).mockReturnValue(contractState);
});

describe("e-mail integration and contract", () => {
  it("says beside the title whether the account is integrated, and nothing of the account itself", () => {
    const html = tab();
    expect(html).toContain("Integrado");
    expect(html.indexOf("E-mail")).toBeLessThan(html.indexOf("Integrado"));
    for (const hidden of ["Credenciais", "Service ID", "Public Key", "Private Key", "Endereço público do sistema", "EMAILJS_", "Allow EmailJS API", "•"]) expect(html).not.toContain(hidden);
    vi.mocked(useEmailSettings).mockReturnValue(emailState(settingsOf({ integrated: false })));
    expect(tab()).toContain("Não integrado");
  });

  it("puts the contract, with its usage, right above the messages", () => {
    const html = tab();
    expect(html).toContain("12/500");
    expect(html).toContain("Vigente");
    expect(html.indexOf("Contrato e cota")).toBeLessThan(html.indexOf("Mensagens"));
    for (const gone of ["Estado da integração", "mensagens este mês", "Ativo no município", "Salvar cota", "Encerrar contrato", "Zerar cota do mês"]) expect(html).not.toContain(gone);
  });

  it("gives only the master the contract fields and its switch, the only one of the channel", () => {
    const editor = tab();
    expect(editor.match(/type="checkbox"/g)).toHaveLength(1);
    expect(editor.indexOf("Contrato e cota")).toBeLessThan(editor.indexOf('type="checkbox"'));
    expect(editor).toContain("Limite mensal");
    const viewer = tab({ master: false });
    expect(viewer).toContain("12/500");
    expect(viewer).not.toContain("Limite mensal");
    expect(viewer).not.toContain('type="checkbox"');
  });

  it("leaves the message switches to the account, whatever the state of the contract", () => {
    vi.mocked(useMessageContract).mockReturnValue({ ...contractState, contractOn: false, live: { ...contractState.live!, state: ContractState.OFF } });
    const html = tab({ master: false });
    expect(html).toContain("Desativado");
    expect(html).not.toMatch(/role="switch"[^>]*disabled=""/);
    expect(on(html)).toBe(ACTIVE_USES);
  });

  it("reads the contract of the e-mail channel for the municipality, and for none while the viewer cannot manage", () => {
    tab();
    expect(vi.mocked(useMessageContract)).toHaveBeenLastCalledWith("email", "municipality-a");
    tab({ canManage: false });
    expect(vi.mocked(useMessageContract)).toHaveBeenLastCalledWith("email", "");
  });

  it("shows no contract without a municipality, and no badge while the screen is not loaded", () => {
    expect(tab({ municipalityId: "" })).not.toContain("Contrato e cota");
    vi.mocked(useEmailSettings).mockReturnValue(emailState(null));
    expect(tab()).not.toContain("Integrado");
  });
});

describe("e-mail messages", () => {
  it("lists every message in one table, with nothing of a template: no id, no variable, nothing to save", () => {
    for (const master of [true, false]) {
      const html = tab({ master });
      expect(html.match(/<tr>/g)).toHaveLength(emailUses.length + 1);
      for (const use of emailUses) expect(html).toContain(use.label);
      for (const gone of ["ID do template", "Variáveis", "Salvar templates", "Cole o ID aqui", "Configurado", "Sem template", "{{"]) expect(html).not.toContain(gone);
      expect(html).toContain('<th class="tw:w-full">Mensagem</th>');
      expect(html).toContain("<th>Ativo</th>");
    }
    expect(tab()).not.toContain("Confirmação de telefone");
  });

  it("shows a switch per message, on when the municipality turned it on", () => {
    const html = tab({ master: false });
    expect(html.match(/<td><div class="integration-table-actions">/g)).toHaveLength(emailUses.length);
    expect(html.match(/role="switch"/g)).toHaveLength(emailUses.length);
    expect(on(html)).toBe(ACTIVE_USES);
    expect((html.match(/whatsapp-switch whatsapp-switch--on/g) || []).length).toBe(ACTIVE_USES);
    expect(html).not.toMatch(LOCK);
  });

  it("locks every switch off while the account is not integrated", () => {
    vi.mocked(useEmailSettings).mockReturnValue(emailState(settingsOf({ integrated: false })));
    const html = tab({ master: false });
    expect(on(html)).toBe(0);
    expect(html.match(/role="switch"[^>]*disabled=""/g)).toHaveLength(emailUses.length);
    expect(html.match(LOCK)).toHaveLength(emailUses.length);
  });

  it("hides the switches without a municipality, and asks for one", () => {
    vi.mocked(useEmailSettings).mockReturnValue(emailState(settingsOf({ municipal: false, identity: null })));
    const html = tab({ municipalityId: "" });
    expect(html).toContain("Selecione um município para ligar ou desligar as mensagens.");
    expect(html).not.toContain("<th>Ativo</th>");
    expect(html).not.toContain('role="switch"');
    expect(html).not.toContain("Identificação nos e-mails");
  });

  it("puts the way to read the message in the right corner of each row, even without a municipality", () => {
    for (const municipalityId of ["municipality-a", ""]) {
      vi.mocked(useEmailSettings).mockReturnValue(emailState(settingsOf({ municipal: Boolean(municipalityId) })));
      const html = tab({ municipalityId });
      expect(html).toContain('<th class="tw:w-full">Mensagem</th>');
      expect(html.match(/aria-label="Ver mensagem: [^"]+"/g)).toHaveLength(emailUses.length);
      for (const use of emailUses) expect(html).toContain(`aria-label="Ver mensagem: ${use.label}"`);
    }
  });

  it("shows the message in a centered window as the tutor reads it: sender, subject, text, data, button and the footer contacts", () => {
    const html = renderToStaticMarkup(<EmailPreviewModal row={rows[0]} identity={town} municipalityId="municipality-a" returnFocus={null} onClose={noop} />);
    expect(html).toContain('class="config-modal" role="dialog" aria-modal="true"');
    for (const text of [rows[0].label, "De: Animal Department · Assunto: Recebemos sua solicitação", "Olá, Maria.", "Ela está em análise.",
      "Protocolo", "000123/2026", "Acompanhar solicitação", "Animal Department · Test Town", "Contato · (48) 3000-0000", "town@example.test",
      "/public/municipalities/municipality-a/brasao", "/public/municipalities/municipality-a/department-logo", "Valores de exemplo.", "Fechar"]) expect(html).toContain(text);
    const code = renderToStaticMarkup(<EmailPreviewModal row={{ ...rows[0], preview: { ...preview, code: "123456", details: [], actionLabel: "" } }}
      identity={null} municipalityId="" returnFocus={null} onClose={noop} />);
    expect(code).toContain("123456");
    expect(code).toContain("Assunto: Recebemos sua solicitação");
    for (const absent of ["Acompanhar solicitação", "Protocolo", "Contato ·", "De:", "email-preview-details", "/public/municipalities/"]) expect(code).not.toContain(absent);
  });

  it("says who the e-mails identify, and whether the brasão and the department logo will appear", () => {
    const ready = tab({ master: false });
    expect(ready).toContain("<strong>Test Town</strong> · Animal Department · Brasão: cadastrado · Logo do órgão: cadastrado");
    expect(ready).not.toContain("APP_PUBLIC_URL");
    const identity = (brasao: string, departmentLogo: string) => settingsOf({ identity: { ...town, departmentName: "", senderName: "Test Town", brasao, departmentLogo } });
    vi.mocked(useEmailSettings).mockReturnValue(emailState(identity(EmailImageStatus.READY, EmailImageStatus.MISSING)));
    const noLogo = tab({ master: false });
    expect(noLogo).toContain("Brasão: cadastrado · Logo do órgão: não cadastrado ⚠");
    expect(noLogo).not.toContain("Animal Department");
    expect(noLogo).not.toContain("APP_PUBLIC_URL");
    vi.mocked(useEmailSettings).mockReturnValue(emailState(identity(EmailImageStatus.MISSING, EmailImageStatus.NO_PUBLIC_URL)));
    const noAddress = tab({ master: false });
    expect(noAddress).toContain("Brasão: não cadastrado ⚠ · Logo do órgão: cadastrado");
    expect(noAddress).toContain("As imagens ficam fora dos e-mails até o endereço público (APP_PUBLIC_URL) ser cadastrado nas variáveis do servidor ⚠");
  });

  it("has no shared option to send one notice through more than one channel", () => {
    for (const master of [true, false]) expect(tab({ master })).not.toContain("mais de um canal");
  });
});

describe("e-mail tab states", () => {
  it("is restricted for who cannot manage, and asks a non-master for a municipality", () => {
    expect(tab({ canManage: false })).toContain("restrita à administração");
    expect(tab({ canManage: false })).not.toContain("Credenciais");
    expect(tab({ municipalityId: "", master: false })).toContain("Selecione um município para configurar o e-mail.");
  });

  it("shows loading and an error with a way to try again, without the table", () => {
    vi.mocked(useEmailSettings).mockReturnValue(emailState(null, { loading: true }));
    expect(tab()).toContain("Carregando a integração de e-mail...");
    vi.mocked(useEmailSettings).mockReturnValue(emailState(null, { error: "Não foi possível carregar a integração de e-mail." }));
    const failed = tab();
    expect(failed).toContain("Não foi possível carregar a integração de e-mail.");
    expect(failed).toContain("Carregar novamente");
    expect(failed).not.toContain("<table");
    expect(failed).not.toContain("Credenciais");
  });

  it("shows the failure of a switch without hiding the table", () => {
    vi.mocked(useEmailSettings).mockReturnValue(emailState(settingsOf(), { error: "Só é possível ligar mensagens com a conta de e-mail integrada." }));
    const failed = tab({ master: false });
    expect(failed).toContain("Só é possível ligar mensagens");
    expect(failed).toContain("<table");
    expect(failed).not.toContain("Carregar novamente");
  });
});
