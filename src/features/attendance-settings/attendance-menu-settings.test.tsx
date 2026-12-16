import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_ATTENDANCE_MENU } from "../../../shared/attendance-settings-contract.js";
import { MenuDraftRow, MenuOptionRow } from "./attendance-menu-row";
import { menuWithDraft } from "./use-attendance-menu-settings";

const noop = () => undefined;
const menu = DEFAULT_ATTENDANCE_MENU.map((option) => ({ ...option }));
const [procedures, castration, , attendant] = menu;
const sectors = [{ id: "desk", name: "Balcão", color: null, attendants: 2 }, { id: "empty", name: "Vazio", color: null, attendants: 0 }];
const rowProps = { number: 1, sectors, locked: false, canMoveUp: true, canMoveDown: true, onEdit: noop, onMove: noop, onRemove: noop };
const draftProps = { number: 1, sectors, saving: false, error: "", onChange: noop, onCancel: noop, onSave: noop };

describe("the option being written", () => {
  it("keeps the position of an option and puts a new one right before the way to a person", () => {
    expect(menuWithDraft(menu, { index: 1, name: "  Clínica ", sectorId: "desk" })[1]).toEqual({ id: "castration", name: "Clínica", sectorId: "desk" });
    const added = menuWithDraft(menu, { index: null, name: "Vacinação", sectorId: null });
    expect(added.map(({ name }) => name)).toEqual(["Solicitar procedimento", "Castração", "Adoção", "Vacinação", "Falar com atendente"]);
    expect(added[3].id).toBe("");
  });

  it("never gives a fixed option a sector", () => {
    expect(menuWithDraft(menu, { index: 3, name: "Atendente", sectorId: "desk" })[3]).toEqual({ ...attendant, name: "Atendente" });
  });
});

describe("the rows of the menu", () => {
  it("offers the public gallery only to a pilot menu and clears the previous human destination", () => {
    const draft = { index: 2, name: "Adoção", sectorId: null, adoptionGallery: true };
    const saved = menuWithDraft(menu, { ...draft, sectorId: "desk" })[2];
    expect(saved).toEqual({ id: "adoption", name: "Adoção", sectorId: null, adoptionGallery: true });
    const active = renderToStaticMarkup(<MenuDraftRow {...draftProps} procedures={[]} option={saved} draft={draft} />);
    expect(active).toContain("Página de adoção");
    expect(active).not.toContain(">Destino<");
    expect(renderToStaticMarkup(<MenuOptionRow {...rowProps} procedures={[]} option={saved} />)).toContain("Acessar adoção");
    expect(renderToStaticMarkup(<MenuDraftRow {...draftProps} option={menu[2]} draft={draft} />)).not.toContain("Página de adoção");
  });

  it("lets a fixed option only change its name", () => {
    const html = renderToStaticMarkup(<MenuOptionRow {...rowProps} option={procedures} />);
    expect(html).toContain('aria-label="Opção fixa"');
    expect(html).toContain("Envia o formulário de solicitação");
    expect(html).toContain('aria-label="Editar Solicitar procedimento"');
    expect(html).not.toContain("Apagar");
    expect(html).not.toContain("Subir");
  });

  it("tells where an option sends the person and warns about a sector nobody attends", () => {
    expect(renderToStaticMarkup(<MenuOptionRow {...rowProps} option={castration} />)).toContain("Abre o atendimento na Triagem");
    const desk = renderToStaticMarkup(<MenuOptionRow {...rowProps} option={{ ...castration, sectorId: "desk" }} />);
    expect(desk).toContain("Abre o atendimento no setor Balcão");
    expect(desk).not.toContain("Ninguém atende");
    expect(renderToStaticMarkup(<MenuOptionRow {...rowProps} option={{ ...castration, sectorId: "empty" }} />)).toContain("Ninguém atende no setor Vazio");
    expect(renderToStaticMarkup(<MenuOptionRow {...rowProps} option={{ ...castration, sectorId: "gone" }} />)).toContain("o atendimento abre na Triagem");
    const html = renderToStaticMarkup(<MenuOptionRow {...rowProps} option={castration} canMoveUp={false} />);
    expect(html).toMatch(/aria-label="Subir Castração"[^>]*disabled/);
    expect(html).toContain('aria-label="Apagar Castração"');
  });

  it("writes the name with its counter and, for an option that is not fixed, the destination", () => {
    const html = renderToStaticMarkup(<MenuDraftRow {...draftProps} option={castration} draft={{ index: 1, name: "Castração", sectorId: null }} />);
    expect(html).toContain("Nome no menu (9/24)");
    expect(html).toContain('maxLength="24"');
    expect(html).toContain(">Destino<");
    expect(html).toContain(">Triagem</option>");
    expect(html).toContain(">Balcão</option>");
    const fixed = renderToStaticMarkup(<MenuDraftRow {...draftProps} option={attendant} draft={{ index: 3, name: "Falar com atendente", sectorId: null }} />);
    expect(fixed).not.toContain(">Destino<");
    const empty = renderToStaticMarkup(<MenuDraftRow {...draftProps} option={null} draft={{ index: null, name: " ", sectorId: "empty" }} error="Já existe" />);
    expect(empty).toContain("Ninguém atende no setor Vazio");
    expect(empty).toContain("Já existe");
    expect(empty.match(/<button[^>]*type="submit"[^>]*>/)?.[0]).toContain("disabled");
  });
});
