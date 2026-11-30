import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { contrastRatio, MIN_TEXT_CONTRAST, NEUTRAL_SECTOR_COLOR, sectorColorTokens } from "./sector-color";
import { SectorColorField } from "./sector-color-field";
import { SectorStrip } from "./sector-strip";

const noop = () => undefined;

describe("sectorColorTokens", () => {
  it("keeps readable text on the soft background for light, dark and saturated colors", () => {
    for (const color of ["#FFFFFF", "#FFFF00", "#00FF00", "#1F7A5C", "#000000", "#E11D48", "#93C5FD"]) {
      const { accent, soft, text } = sectorColorTokens(color);
      expect(accent).toBe(color);
      expect(contrastRatio(text, soft)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    }
  });

  it("falls back to the neutral gray without a color or with an invalid one", () => {
    for (const color of [undefined, null, "", "red", "#FFF"]) expect(sectorColorTokens(color).accent).toBe(NEUTRAL_SECTOR_COLOR);
  });

  it("normalizes a lowercase color", () => {
    expect(sectorColorTokens("#1f7a5c").accent).toBe("#1F7A5C");
  });
});

describe("SectorStrip", () => {
  it("shows the sector name, whole in the tooltip, on the derived colors", () => {
    const html = renderToStaticMarkup(<SectorStrip name="Triagem documental e cadastro" color="#1F7A5C" />);
    const { soft } = sectorColorTokens("#1F7A5C");
    expect(html).toContain('title="Triagem documental e cadastro"');
    expect(html).toContain(">Triagem documental e cadastro<");
    expect(html.toLowerCase()).toContain("border-left-color:#1f7a5c");
    expect(html.toLowerCase()).toContain(`background-color:${soft.toLowerCase()}`);
  });
});

describe("SectorColorField", () => {
  const field = (value: string) => renderToStaticMarkup(<SectorColorField value={value} sectorName="Agenda" onChange={noop} />);

  it("keeps the swatch and the HEX code in step and previews the strip", () => {
    const html = field("#1F7A5C");
    expect(html).toContain('type="color"');
    expect(html).toContain('value="#1f7a5c"');
    expect(html).toContain('value="#1F7A5C"');
    expect(html).toContain(">Agenda<");
    expect(html).not.toContain('role="alert"');
  });

  it("shows the neutral gray and no way back when the sector uses the default", () => {
    const html = field("");
    expect(html).toContain(`value="${NEUTRAL_SECTOR_COLOR.toLowerCase()}"`);
    expect(html).toMatch(/aria-label="Usar a cor padrão"[^>]*disabled=""/);
  });

  it("points out an invalid code", () => {
    const html = field("#12");
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("Use o formato #RRGGBB.");
  });
});
