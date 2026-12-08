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
  hook.mockReturnValue({ loading: false, error: "", result: null, ...state });
  return renderToStaticMarkup(<PublicRequestTracking municipalityId={municipalityId} municipalityName="Cidade A"
    initialProtocol="000123/2026" onLogin={vi.fn()} />);
}

describe("public request tracking", () => {
  it("takes the protocol from the receipt, shows its municipality and offers separate tutor sign-in", () => {
    const html = render();
    expect(hook).toHaveBeenLastCalledWith("town-a");
    expect(html).toContain('value="000123/2026"');
    expect(html.match(/<input\b/g)).toHaveLength(1);
    expect(html).toContain("Protocolo ou CPF");
    expect(html).toContain("Cidade A");
    expect(html).toContain("Acessar minha área");
    expect(html).not.toMatch(/aria-pressed|Forma de consulta|Enviar código|Baixar requerimento/);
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

  it("routes both formats from the same field and only queries with a valid identifier", () => {
    const openLogin = vi.fn();
    const consult = vi.fn();
    const clearLookup = vi.fn();
    hook.mockReturnValue({ loading: false, error: "", result: null, consult, clearLookup });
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
    function submitValue(value: string) {
      const label = Children.toArray(form().props.children).find((node): node is ReactElement => isValidElement(node) && node.type === "label")!;
      label.props.children[1].props.onChange({ target: { value } });
      form().props.onSubmit({ preventDefault: vi.fn() });
    }

    try {
      submitValue("111.111.111-11");
      expect(clearLookup).toHaveBeenCalledOnce();
      expect(openLogin).not.toHaveBeenCalled();
      expect(renderToStaticMarkup(draw())).toContain("Informe um CPF válido.");
      submitValue("52998224725");
      submitValue(" 529.982.247-25 ");
      expect(openLogin.mock.calls).toEqual([["52998224725"], ["52998224725"]]);
      expect(consult).not.toHaveBeenCalled();
      expect(renderToStaticMarkup(draw())).not.toContain("Informe um CPF válido.");

      submitValue("#000123/2026");
      submitValue("0001232026");
      submitValue("1234567/2026");
      expect(consult.mock.calls).toEqual([["000123/2026"], ["000123/2026"], ["1234567/2026"]]);

      submitValue("000123");
      expect(consult).toHaveBeenCalledTimes(3);
      expect(openLogin).toHaveBeenCalledTimes(2);
      expect(renderToStaticMarkup(draw())).toContain("Informe um protocolo com número e ano ou um CPF válido.");
    } finally {
      vi.mocked(useId).mockImplementation(realUseId!);
      vi.mocked(useState).mockImplementation(realUseState!);
    }
  });
});
