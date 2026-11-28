import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PublicRequestEvent } from "../../../shared/request-access-contract.js";
import { RequestStatus } from "../../../shared/request-contract.js";
import { PublicRequestTracking } from "./public-request-tracking";

const hook = vi.hoisted(() => vi.fn());
vi.mock("./use-public-request-status", () => ({ usePublicRequestStatus: hook }));

function render(state: Record<string, unknown> = {}, municipalityId = "town-a") {
  hook.mockImplementation((_municipalityId, initialProtocol) => ({ protocol: initialProtocol, loading: false, error: "", result: null, ...state }));
  return renderToStaticMarkup(<PublicRequestTracking municipalityId={municipalityId} municipalityName="Cidade A"
    initialProtocol="000123/2026" onLogin={vi.fn()} />);
}

describe("public request tracking", () => {
  it("takes the protocol from the receipt, shows its municipality and offers separate tutor sign-in", () => {
    const html = render();
    expect(hook).toHaveBeenLastCalledWith("town-a", "000123/2026");
    expect(html).toContain('value="000123/2026"');
    expect(html).toContain("Cidade A");
    expect(html).toContain("Acessar minha área");
    expect(html).not.toMatch(/CPF|Enviar código|Baixar requerimento/);
  });

  it("displays public movements on their calendar day without the hour", () => {
    const html = render({ result: { protocol: "000123/2026", status: RequestStatus.SCHEDULED, events: [
      { type: PublicRequestEvent.DATE_CHANGED, date: "2026-11-03" },
      { type: PublicRequestEvent.SCHEDULE_CONFIRMED, date: "2026-11-04" },
    ] } });
    expect(html).toContain("Solicitação #000123/2026 · Agendado");
    expect(html).toContain('class="prm-history-timeline" aria-label="Linha do tempo do processo"');
    expect(html).toContain("Agendamento confirmado");
    expect(html).toContain("Data alterada");
    expect(html).toContain("4 de novembro de 2026");
    expect(html).not.toContain("<time");
  });

  it("shows lookup errors and preserves the input for correction, including before municipality selection", () => {
    expect(render({ error: "Confira o protocolo." })).toContain('role="alert">Confira o protocolo.');
    expect(render({ loading: true })).toContain("Consultando...");
    expect(render({}, "")).toContain("Selecione o município");
  });
});
