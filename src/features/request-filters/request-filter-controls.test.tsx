import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ActiveFiltersBar } from "./active-filters-bar";
import { RequestFiltersDrawer } from "./request-filters-drawer";
import { FiltersToolbar } from "../../components/filters-toolbar";
import { buildRequestFacetCounts, initialRequestFilters, RequestFilterDimension } from "./request-filters";

const noop = vi.fn();

describe("request filter controls", () => {
  it("keeps Hoje pressed and Filtros expanded with native buttons and counts", () => {
    const html = renderToStaticMarkup(
      <FiltersToolbar shortcut={{ label: "Hoje", active: true, count: 9, onToggle: noop }} activePillCount={2} drawerOpen onOpenDrawer={noop} />,
    );

    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-ui-button=""/);
    expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*aria-expanded="true"[^>]*data-ui-button=""/);
    expect(html).toMatch(/Hoje<span[^>]*>9<\/span>/);
    expect(html).toMatch(/Filtros<span[^>]*>2<\/span>/);
  });

  it("shows only Filtros on a screen without the Hoje toggle", () => {
    const html = renderToStaticMarkup(
      <FiltersToolbar sectionLabel="Agenda" activePillCount={0} drawerOpen={false} onOpenDrawer={noop} />,
    );

    expect(html).toContain('aria-label="Filtros de agenda"');
    expect(html).not.toContain("Hoje");
    expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"[^>]*data-ui-button=""/);
  });

  it("replaces Procedimento with a return button and hides Hoje while procedures are open", () => {
    const toolbar = (active: boolean) => renderToStaticMarkup(
      <FiltersToolbar shortcut={{ label: "Hoje", active: true, count: 9, onToggle: noop }}
        procedures={{ active, onToggle: noop }} activePillCount={0} drawerOpen={false} onOpenDrawer={noop} />,
    );

    expect(toolbar(false)).toMatch(/Hoje[\s\S]*<button[^>]*>Procedimento<\/button>/);
    expect(toolbar(true)).toMatch(/<button[^>]*>[\s\S]*?Voltar à lista<\/button>/);
    expect(toolbar(true)).not.toContain("Hoje");
  });

  it("places the clear control in the same toolbar as Filtros", () => {
    const html = renderToStaticMarkup(
      <FiltersToolbar activePillCount={1} drawerOpen={false} onOpenDrawer={noop} onClearFilters={noop} />,
    );
    expect(html).toMatch(/<nav[^>]*>[\s\S]*?Filtros<span[^>]*>1<\/span><\/button><button[^>]*>Limpar filtros<\/button><\/nav>/);
  });

  it("keeps the result count and a named remove action on every active chip", () => {
    const html = renderToStaticMarkup(
      <ActiveFiltersBar
        resultCount={1}
        pills={[{ dimension: RequestFilterDimension.STAGES, label: "Etapa: Novas" }]}
        canClear
        onClearDimension={noop}
        onClearAll={noop}
      />,
    );

    expect(html).toMatch(/aria-live="polite">1 solicitação<\/span>/);
    expect(html).toMatch(/<button[^>]*aria-label="Remover filtro Etapa: Novas"[^>]*data-ui-button=""/);
    expect(html).toContain("Limpar filtros");
  });

  it("offers Limpar filtros only when the screen says there is something to clear", () => {
    const html = renderToStaticMarkup(
      <ActiveFiltersBar resultCount={3} pills={[]} canClear={false} onClearDimension={noop} onClearAll={noop} />,
    );

    expect(html).toContain("3 solicitações");
    expect(html).not.toContain("Limpar filtros");
  });

  it("uses a managed side dialog with native filter checkboxes, a named search, a close action and Ativar", () => {
    const html = renderToStaticMarkup(
      <RequestFiltersDrawer
        sectionLabel="Relatórios"
        filters={initialRequestFilters}
        counts={buildRequestFacetCounts([], initialRequestFilters, { today: "" })}
        typeOptions={[]}
        assigneeOptions={Array.from({ length: 7 }, (_, index) => ({ value: String(index), label: `Responsável ${index}` }))}
        onToggleStage={noop} onToggleType={noop} onToggleAssignee={noop}
        onClearAll={noop} onClose={noop} onApply={noop}
      />,
    );

    expect(html).toContain('data-managed-dialog=""');
    expect(html).toMatch(/role="dialog" aria-modal="true" aria-labelledby="([^"]+)"[\s\S]*<h3[^>]*id="\1"[^>]*>Filtros<\/h3>/);
    const header = html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)?.[1];
    expect(header).toContain("Relatórios");
    expect(header).toContain(">Filtros</h3>");
    expect(header).toMatch(/<button[^>]*aria-label="Fechar filtros"[^>]*data-ui-close-button=""/);
    expect(header).not.toContain('type="checkbox"');
    expect(html).toMatch(/<input[^>]*aria-label="Buscar responsável\.\.\."[^>]*data-ui-input=""/);
    expect(html).toContain('type="checkbox"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Limpar<\/button>/);
    expect(html).toMatch(/<button[^>]*>Ativar<\/button>/);
    expect(html).not.toMatch(/Ver \d+ solicita/);
  });

  it("shows Confirmar chegada with its checked state and count when the workspace offers reception", () => {
    const props = {
      filters: { ...initialRequestFilters, arrivalPending: true },
      counts: { ...buildRequestFacetCounts([], initialRequestFilters, { today: "" }), arrivalPending: 2 },
      typeOptions: [], assigneeOptions: [],
      onToggleStage: noop, onToggleType: noop, onToggleAssignee: noop, onClose: noop,
    };
    const html = renderToStaticMarkup(<RequestFiltersDrawer {...props} onToggleArrival={noop} />);
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*checked=""[^>]*><span[^>]*>Confirmar chegada<\/span><small[^>]*>2<\/small>/);
    expect(html).not.toMatch(/>Ativar<\/button>|>Limpar<\/button>/);
    expect(renderToStaticMarkup(<RequestFiltersDrawer {...props} />)).not.toContain("Confirmar chegada");
  });
});
