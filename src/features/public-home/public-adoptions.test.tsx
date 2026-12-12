import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PublicAdoptionFacts } from "./public-adoptions";

it("shows the recorded adoption facts including negative answers", () => {
  const html = renderToStaticMarkup(<PublicAdoptionFacts breed="Poodle" vaccinated={false} dewormed />);
  expect(html).toContain("<dt>Raça</dt><dd>Poodle</dd>");
  expect(html).toContain("<dt>Vacinas em dia</dt><dd>Não</dd>");
  expect(html).toContain("<dt>Já tomou vermífugo</dt><dd>Sim</dd>");
});

it("omits missing data from the public facts", () => {
  expect(renderToStaticMarkup(<PublicAdoptionFacts breed="  " />)).toBe("");
  expect(renderToStaticMarkup(<PublicAdoptionFacts vaccinated />)).not.toContain("vermífugo");
});
