import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdoptionAnimalCard } from "./adoption-animal-card";

const noop = () => {};
const animal = (fields = {}) => ({
  id: "11111111-1111-4111-8111-111111111111", name: "Mel", species: "felino", status: "disponivel",
  photos: ["https://fotos.teste.local/mel-1.jpg", "https://fotos.teste.local/mel-2.jpg"], interests: [{ id: "i1" }, { id: "i2" }], ...fields,
});

describe("adoption animal card", () => {
  it("on the public home shows who is interested, the share link and the action, without the name over the photo", () => {
    const html = renderToStaticMarkup(
      <AdoptionAnimalCard animal={animal()} showNameInFooter shareable onPhotoClick={noop}>
        <button type="button">Quero adotar</button>
      </AdoptionAnimalCard>,
    );
    expect(html).toContain("adoption-animal-card");
    expect(html).toMatch(/<span class="adoption-interest-count has-interest">.*2 interessados<\/span>/);
    expect(html).toContain("Compartilhar");
    expect(html).toContain("Quero adotar");
    expect(html).toContain('<h3 class="public-adoption-card-name">Mel</h3>');
    expect(html).not.toMatch(/tw:truncate[^"]*">Mel</);
  });

  it("in the panel shows the name on the photo and opens the interested people, with no share link when not shareable", () => {
    const html = renderToStaticMarkup(
      <AdoptionAnimalCard animal={animal({ interests: [] })} showName onPhotoClick={noop} onInterestsClick={noop} />,
    );
    expect(html).toMatch(/tw:truncate[^"]*">Mel<\/span>/);
    expect(html).toMatch(/<button type="button" class="adoption-interest-count [^"]*" aria-label="Ver 0 interessados em Mel">/);
    expect(html).not.toContain("Compartilhar");
  });
});
