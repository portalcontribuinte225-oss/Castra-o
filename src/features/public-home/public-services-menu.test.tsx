import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PublicMetrics } from "./public-metrics";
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
    expect(nav).not.toContain("Denunciar");
    expect(nav.match(/<button/g)).toHaveLength(4);
    expect(nav.match(/aria-current="true"/g)).toHaveLength(1);
    expect(nav).toMatch(/aria-current="true"[^>]*>.*?Acompanhar solicitação/);
  });

  it("keeps the services of a wide header at their own width", () => {
    const html = renderToStaticMarkup(<PublicServiceButtons services={publicHomeServices} activeServiceId={null} onSelect={noop} onEnter={noop} />);
    expect(html).not.toContain("tw:w-full");
    expect(html).not.toContain('aria-current="true"');
    expect(html).not.toContain("Denunciar");
  });

  it("shows the adopted and procedure metrics", () => {
    const html = renderToStaticMarkup(<PublicMetrics />);
    expect(html).toContain("adotados");
    expect(html).toContain("procedimentos");
    expect(html).not.toMatch(/castrações|ONGs parceiras/);
  });
});
