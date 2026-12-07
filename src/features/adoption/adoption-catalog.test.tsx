import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AdoptionStatus } from "../../../shared/adoption-contract.js";
import { PublicAdoptions } from "../public-home/public-adoptions";
import { usePublicAdoptions } from "../public-home/use-public-adoptions";
import { AdoptionView } from "./adoption-view";
import { useMunicipalAdoptions } from "./use-municipal-adoptions";

vi.mock("../public-home/use-public-adoptions", () => ({ usePublicAdoptions: vi.fn() }));
vi.mock("./use-municipal-adoptions", () => ({ useMunicipalAdoptions: vi.fn() }));

const olderAnimals = ["Thor", "Mel", "Bob", "Luna", "Paçoca", "Belinha"];

it.each([0, 24, 30, 105])("renders every one of %i available animals on both adoption screens", (total) => {
  const animals = Array.from({ length: total }, (_, index) => ({
    id: `animal-${index}`,
    name: olderAnimals[index - (total - olderAnimals.length)] ?? `Animal ${index + 1}`,
    species: index % 2 ? "Canino" : "Felino",
    sex: index % 2 ? "Macho" : "Fêmea",
    status: AdoptionStatus.AVAILABLE,
  }));
  vi.mocked(usePublicAdoptions).mockReturnValue({ animals, loading: false, failed: false, updateAnimal: vi.fn() });
  vi.mocked(useMunicipalAdoptions).mockReturnValue({ adoptionAnimals: animals, loading: false, loadError: "",
    retry: vi.fn(), setAdoptionAnimals: vi.fn() });

  const gallery = renderToStaticMarkup(<PublicAdoptions municipalityId="municipality-a" />);
  const panel = renderToStaticMarkup(<AdoptionView currentUser={{ role: "master" }} selectedMunicipalityId="municipality-a" />);
  expect(gallery.match(/<article\b/g) ?? []).toHaveLength(total);
  expect(panel.match(/<article\b/g) ?? []).toHaveLength(total);
  expect(panel).toContain(`Disponíveis (${total})`);
  expect(panel).toContain('aria-label="Animais para adoção"');
  if (total === 30) {
    for (const name of olderAnimals) {
      expect(gallery).toContain(`Ver detalhes de ${name}`);
      expect(panel).toContain(`Editar ${name}`);
      expect(panel).toContain(`Concluir adoção de ${name}`);
    }
  }
});
