import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RequestFormLayout } from "./request-form-layout";
import { RequestStep, publicRequestSteps, publicRequestStepsWithDocuments, requestStepLabels, requestSteps } from "./request-steps";

describe("requestSteps", () => {
  it("lists the four default steps in order", () => {
    expect(requestSteps).toEqual([
      { step: RequestStep.TUTOR, label: "Você" },
      { step: RequestStep.ANIMAL, label: "Animal" },
      { step: RequestStep.SCHEDULE, label: "Agenda" },
      { step: RequestStep.DOCUMENTS, label: "Documentos" },
    ]);
  });

  it("start with the person, and have a label for every step", () => {
    expect(requestSteps[0].step).toBe(RequestStep.TUTOR);
    expect(requestSteps.map((item) => item.label)).toEqual(Object.values(requestStepLabels));
  });

  it("cannot be changed by whoever imports them", () => {
    expect(Object.isFrozen(requestSteps)).toBe(true);
  });
});

describe("RequestFormLayout", () => {
  it("shows Agenda first with the supplied next action and names the last step according to its requirements", () => {
    const noop = () => {};
    const html = renderToStaticMarkup(createElement(RequestFormLayout, {
      stepIndex: 0, steps: publicRequestSteps, stepInvalid: false, internal: false,
      onNavigate: noop, onSubmit: noop, submitting: false, submitDisabled: false, error: "", children: "Vagas",
      nextLabel: "Continuar para dados do animal", nextDisabled: true,
    }));
    expect(html.match(/<li\b/g)).toHaveLength(4);
    expect(html).toContain('role="region" aria-label="Agenda"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Continuar para dados do animal/);
    expect(publicRequestSteps.map(({ label }) => label)).toEqual(["Agenda", "Animais", "Tutor", "Envio"]);
    expect(publicRequestStepsWithDocuments.map(({ label }) => label)).toEqual(["Agenda", "Animais", "Tutor", "Documentos"]);
  });

  it("keeps navigation and one error message outside the content region for every step", () => {
    const noop = () => {};
    for (const [stepIndex, { label }] of requestSteps.entries()) {
      const html = renderToStaticMarkup(createElement(RequestFormLayout, {
        stepIndex, stepInvalid: false, internal: false, onNavigate: noop, onSubmit: noop,
        submitting: false, submitDisabled: false, error: "Revise os dados", children: "Campos da etapa",
      }));

      expect(html).toContain(`role="region" aria-label="${label}"`);
      const steps = html.match(/<ol[^>]*aria-label="Etapas da solicitação">(.*?)<\/ol>/)?.[1];
      expect(steps?.match(/<li\b/g)).toHaveLength(requestSteps.length);
      expect(steps?.match(/aria-current="step"/g)).toHaveLength(1);
      expect(steps?.match(/<li[^>]*aria-current="step"[^>]*>(.*?)<\/li>/)?.[1]).toContain(label);
      expect(steps).not.toContain("<button");
      expect(html).toMatch(/Campos da etapa<\/div><\/div><p[^>]*role="alert">Revise os dados<\/p><div aria-label="Navegação da solicitação" role="group"/);
      expect(html.match(/Revise os dados/g)).toHaveLength(1);
      const footer = html.split('aria-label="Navegação da solicitação"')[1];
      expect(footer).toContain(stepIndex === requestSteps.length - 1 ? "Enviar" : "Próximo");
      expect(footer.includes(">Voltar<")).toBe(stepIndex > 0);
    }
  });

  it("keeps the public navigation at the bottom of a phone and the extra actions on a line of their own", () => {
    const noop = () => {};
    const layout = (internal: boolean) => renderToStaticMarkup(createElement(RequestFormLayout, {
      stepIndex: RequestStep.ANIMAL, stepInvalid: false, internal, onNavigate: noop, onSubmit: noop,
      submitting: false, submitDisabled: false, error: "", children: "Animais", actions: createElement("span", null, "Adicionar outro animal"),
      exit: { label: "Voltar ao início", onClick: noop },
    }));
    const navigation = (html: string) => html.match(/<div aria-label="Navegação da solicitação" role="group" class="([^"]*)"/)?.[1] || "";

    const publicHtml = layout(false);
    expect(navigation(publicHtml)).toContain("(max-height:480px)]:sticky");
    expect(publicHtml).toMatch(/>Voltar<\/button><div class="[^"]*request-form:basis-full[^"]*"><span>Adicionar outro animal<\/span><\/div><button/);
    expect(publicHtml).toMatch(/<button[^>]*class="[^"]*tw:shrink-0[^"]*"[^>]*>Voltar ao início<\/button>/);
    expect(navigation(layout(true))).not.toContain("sticky");
  });

  it("keeps the team navigation and labels for an internal request", () => {
    const noop = () => {};
    const html = renderToStaticMarkup(createElement(RequestFormLayout, {
      stepIndex: RequestStep.DOCUMENTS, stepInvalid: false, internal: true, onNavigate: noop, onSubmit: noop,
      submitting: false, submitDisabled: true, error: "", children: "Documentos da equipe",
    }));
    expect(html).toContain('aria-label="Navegação da solicitação"');
    expect(html).toMatch(/<button(?=[^>]*disabled="")(?=[^>]*data-ui-button="")[^>]*>Encerrar</);
  });
});
