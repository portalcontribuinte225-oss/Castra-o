import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MunicipalitySelectorChip } from "./public-home-controls";

describe("public municipality selector", () => {
  it.each(["", "campinas"])("shows the same action with selection %j", (selectedMunicipalityId) => {
    const html = renderToStaticMarkup(
      <MunicipalitySelectorChip
        municipalities={[{ id: "campinas", name: "Campinas", state: "SP" }]}
        selectedMunicipalityId={selectedMunicipalityId}
        onSelect={() => {}}
      />,
    );

    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>.*Onde ser atendido.*<\/button>/);
    expect(html).not.toContain("Trocar município");
    expect(html).not.toContain("Buscar município");
  });
});
