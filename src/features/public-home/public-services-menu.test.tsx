import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HeroCard } from "./hero-card";
import { REQUEST_ACCESS_SERVICE, publicHomeServices, PublicMenuButton, PublicServiceButtons, PublicServicesMenu } from "./public-services-menu";

const noop = () => {};

describe("public services menu", () => {
  it("opens as a dialog from the ☰ button of a phone", () => {
    const html = renderToStaticMarkup(<PublicMenuButton expanded={false} onClick={noop} />);
    expect(html).toMatch(/<button(?=[^>]*aria-haspopup="dialog")(?=[^>]*aria-expanded="false")[^>]*>.*Menu<\/button>/);
  });

  it("lists the services and the sign-in, marking the open service", () => {
    const html = renderToStaticMarkup(
      <PublicServicesMenu services={publicHomeServices} activeServiceId={REQUEST_ACCESS_SERVICE} onSelect={noop} onEnter={noop} onClose={noop} />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Fechar menu"');
    const nav = html.match(/<nav[^>]*aria-label="Serviços públicos">(.*)<\/nav>/)?.[1] || "";
    for (const label of ["Solicitar procedimento", "Acompanhar solicitação", "Credenciamento", "Entrar"]) {
      expect(nav).toContain(label);
    }
    expect(nav.match(/<button/g)).toHaveLength(4);
    expect(nav.match(/aria-current="true"/g)).toHaveLength(1);
    expect(nav).toMatch(/aria-current="true"[^>]*>.*?Acompanhar solicitação/);
  });

  it("keeps the services of a wide header at their own width", () => {
    const html = renderToStaticMarkup(<PublicServiceButtons services={publicHomeServices} activeServiceId={null} onSelect={noop} onEnter={noop} />);
    expect(html).not.toContain("tw:w-full");
    expect(html).not.toContain('aria-current="true"');
  });

  it("uses the two home actions as buttons and shows only confirmed totals", () => {
    const actions = { onGoToAdoption: noop, onPublicRequest: noop };
    const withoutMetrics = renderToStaticMarkup(<HeroCard {...actions} />);
    const buttons = withoutMetrics.match(/<button\b.*?<\/button>/g) || [];
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toContain("Ver animais para adoção");
    expect(buttons[1]).toContain("Solicitar procedimento");
    expect(withoutMetrics).not.toMatch(/animais adotados|procedimentos realizados/);
    const confirmed = renderToStaticMarkup(<HeroCard {...actions} metrics={{ adoptedCount: 0, completedProcedureCount: 37 }} />);
    expect(confirmed).toContain("0 animais adotados");
    expect(confirmed).toContain("37 procedimentos realizados");
    expect(confirmed).not.toMatch(/ONGs parceiras|Agendar castração|Quero adotar/);
  });

  it.each(["service", "request"] as const)("uses the home action cards in a single column in the %s sidebar", (variant) => {
    const actions = { onGoToAdoption: noop, onPublicRequest: noop };
    const home = renderToStaticMarkup(<HeroCard {...actions} />);
    const sidebar = renderToStaticMarkup(<HeroCard variant={variant} {...actions} />);
    expect(sidebar.match(/<button\b.*?<\/button>/g)).toEqual(home.match(/<button\b.*?<\/button>/g));
    expect(sidebar).not.toContain("tw:sm:grid-cols-2");
  });
});
