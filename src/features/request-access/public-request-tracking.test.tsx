import { Children, isValidElement, useId, useState } from "react";
import type { ReactElement, SetStateAction } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PublicRequestEvent } from "../../../shared/request-access-contract.js";
import { RequestStatus } from "../../../shared/request-contract.js";
import { PublicRequestTracking } from "./public-request-tracking";

const hook = vi.hoisted(() => vi.fn());
vi.mock("./use-public-request-status", () => ({ usePublicRequestStatus: hook }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useId: vi.fn(react.useId), useState: vi.fn(react.useState) };
});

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
    expect(html).toMatch(/aria-pressed="true"[^>]*>Por protocolo/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Por CPF/);
    expect(html).not.toMatch(/CPF do tutor|Enviar código|Baixar requerimento/);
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

  it("clears protocol results when changing modes and opens sign-in only with a valid CPF", () => {
    const openLogin = vi.fn();
    const consult = vi.fn();
    const clearLookup = vi.fn();
    hook.mockReturnValue({ protocol: "000123/2026", loading: false, error: "Confira o protocolo.", result: null, consult, clearLookup });
    const states: unknown[] = [];
    let index = 0;
    const realUseId = vi.mocked(useId).getMockImplementation();
    const realUseState = vi.mocked(useState).getMockImplementation();
    vi.mocked(useId).mockReturnValue("lookup-error");
    vi.mocked(useState).mockImplementation((initial?: unknown) => {
      const current = index++;
      if (current === states.length) states.push(initial);
      return [states[current], (update: SetStateAction<unknown>) => { states[current] = update; }];
    });

    function draw() {
      index = 0;
      return PublicRequestTracking({ municipalityId: "town-a", initialProtocol: "000123/2026", onLogin: openLogin });
    }
    function form() {
      return Children.toArray(draw().props.children).find((node): node is ReactElement => isValidElement(node) && node.type === "form")!;
    }
    function typeValue(value: string) {
      form().props.children[1].props.children[1].props.onChange({ target: { value } });
    }

    try {
      form().props.children[0].props.children[1].props.onClick();
      expect(clearLookup).toHaveBeenCalledOnce();
      typeValue("111.111.111-11");
      form().props.onSubmit({ preventDefault: vi.fn() });
      expect(openLogin).not.toHaveBeenCalled();
      const invalid = renderToStaticMarkup(draw());
      expect(invalid).toContain("Informe um CPF válido.");
      expect(invalid).not.toContain("Confira o protocolo.");
      typeValue("52998224725");
      expect(renderToStaticMarkup(draw())).toContain('value="529.982.247-25"');
      form().props.onSubmit({ preventDefault: vi.fn() });
      expect(openLogin).toHaveBeenCalledOnce();
      expect(openLogin).toHaveBeenCalledWith("52998224725");
      expect(consult).not.toHaveBeenCalled();
    } finally {
      vi.mocked(useId).mockImplementation(realUseId!);
      vi.mocked(useState).mockImplementation(realUseState!);
    }
  });
});
