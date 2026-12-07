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

it.each([0, 24, 30, 105])("renders the internal catalog and an initial public batch of %i animals without pagination controls", (total) => {
  const animals = Array.from({ length: total }, (_, index) => ({
    id: `animal-${index}`,
    name: olderAnimals[index - (total - olderAnimals.length)] ?? `Animal ${index + 1}`,
    species: index % 2 ? "Canino" : "Felino",
    sex: index % 2 ? "Macho" : "Fêmea",
    status: AdoptionStatus.AVAILABLE,
  }));
  vi.mocked(usePublicAdoptions).mockReturnValue({ animals: animals.slice(0, 30), hasMore: total > 30, loadMore: vi.fn(),
    loading: false, failed: false, updateAnimal: vi.fn() });
  vi.mocked(useMunicipalAdoptions).mockReturnValue({ adoptionAnimals: animals, loading: false, loadError: "",
    retry: vi.fn(), setAdoptionAnimals: vi.fn() });

  const gallery = renderToStaticMarkup(<PublicAdoptions municipalityId="municipality-a" />);
  const panel = renderToStaticMarkup(<AdoptionView currentUser={{ role: "master" }} selectedMunicipalityId="municipality-a" />);
  expect(gallery.match(/<article\b/g) ?? []).toHaveLength(Math.min(total, 30));
  expect(panel.match(/<article\b/g) ?? []).toHaveLength(total);
  expect(panel).not.toContain("Registros por página");
  expect(gallery).not.toContain("Carregar mais");
  expect(panel).toContain('aria-label="Animais para adoção"');
  if (total === 0) {
    expect(gallery).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Todos<\/button>/);
    expect(gallery).toMatch(/<button[^>]*aria-pressed="false"[^>]*>Cães<\/button>/);
    expect(gallery).toMatch(/<button[^>]*aria-pressed="false"[^>]*>Gatos<\/button>/);
    expect(gallery).not.toMatch(/<select\b/);
    const toolbar = panel.match(/<nav[^>]*aria-label="Filtros de adoção"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    expect(toolbar).toMatch(/Ordenar adoções[\s\S]*aria-label="Grade"[\s\S]*aria-label="Lista"[\s\S]*>Filtros<\/button>$/);
    expect(toolbar).not.toMatch(/Disponíveis|Com interessados/);
  }
  if (total === 30) {
    for (const name of olderAnimals) {
      expect(gallery).toContain(`Ver detalhes de ${name}`);
      expect(panel).toContain(`Editar ${name}`);
      expect(panel).toContain(`Iniciar adoção de ${name}`);
    }
  }
});
