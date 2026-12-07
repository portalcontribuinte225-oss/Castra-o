import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AdoptionAnimalEditor } from "./adoption-animal-editor";
import { AdoptionConfirmation } from "./adoption-confirmation";

it("collects the existing procedure animal fields at publication without asking its neighborhood", () => {
  const html = renderToStaticMarkup(<AdoptionAnimalEditor animal={null} speciesOptions={[]} breeds={[]} municipalityId="town"
    returnFocus={null} onClose={vi.fn()} onSaved={vi.fn()} />);
  for (const label of ["Tem raça definida?", "Cor da pelagem", "Microchipado", "Já tomou vermífugo?", "As vacinas estão em dia?",
    "Já teve alguma doença?", "Come só ração?"]) expect(html).toContain(label);
  expect(html).not.toContain("Em que bairro ele vive?");
});

it("concludes through the tutor form and exposes the optional procedure booking without clinical tabs", () => {
  const html = renderToStaticMarkup(<AdoptionConfirmation animal={{ name: "Mel" }} municipalityId="town"
    returnFocus={null} canScheduleProcedure onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(html).toContain("Concluir adoção de Mel");
  expect(html).toContain("Concluir e agendar");
  expect(html).toContain("Nome completo");
  expect(html).not.toContain("role=\"tablist\"");
  expect(html).not.toContain("Microchip");
});
