import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PublicAdoptionFacts } from "./public-adoptions";
import { galleryMunicipality, AdoptionGalleryPage } from "./adoption-gallery-page";
import { isFundaiGalleryLink, FUNDAI_GALLERY_PATH, readAdoptionShareId } from "../../../shared/adoption-contract.js";

it("opens the municipal gallery only for its own public link and active municipality", () => {
  const link = (path: string) => new URL(path, "https://pilot.example.test");
  expect(isFundaiGalleryLink(link(FUNDAI_GALLERY_PATH))).toBe(true);
  for (const path of ["/", "/adocao", "/adocao?m=other", "/adocao?m=padrao&m=other", "/?m=padrao&acessar", "/adocao/animal?m=padrao"]) {
    expect(isFundaiGalleryLink(link(path))).toBe(false);
  }
  expect(readAdoptionShareId(link(FUNDAI_GALLERY_PATH).pathname)).toBe("");
  const other = { id: "other", slug: "other" };
  const city = { id: "pilot", slug: "padrao" };
  expect(galleryMunicipality([other, city])).toEqual(city);
  expect(galleryMunicipality([other, { ...city, active: false }])).toBeNull();
  expect(renderToStaticMarkup(<AdoptionGalleryPage />)).toContain("Adoção responsável");
});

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
