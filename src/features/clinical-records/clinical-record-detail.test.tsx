import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { AnimalHistory } from "../animal-services/animal-service-types";
import { useAnimalHistory } from "../animal-services/use-animal-history";
import { ClinicalRecordDetail } from "./clinical-record-detail";

vi.mock("../animal-services/use-animal-history", () => ({ useAnimalHistory: vi.fn() }));

function renderWithMedications(medications: AnimalHistory["medications"], canWrite = false) {
  vi.mocked(useAnimalHistory).mockReturnValue({
    record: {
      animal: { id: "animal-a", name: "Animal exemplo" }, tutor: null,
      formerTutors: [], procedures: [], receipts: [], medications, documents: [],
      nextSchedule: null, latestProcedure: null, canWrite, history: [], nextCursor: null,
    },
    error: "", pageError: "", loading: false, loadingMore: false,
    loadMore: vi.fn(), retry: vi.fn(),
  });
  return renderToStaticMarkup(<ClinicalRecordDetail animalId="animal-a" municipalityId="city-a" municipality={null} onBack={vi.fn()} />);
}

it("lists a saved medication alongside procedures, prescriptions and documents without relying on the timeline page", () => {
  const html = renderWithMedications([{
    id: "visit-a:1", name: "Medicamento de teste", dose: "Dose cadastrada", route: "Via cadastrada",
    interval: "", duration: "", occurredAt: "2026-11-01T10:00:00Z",
  }]);
  expect(html).toMatch(/Procedimentos.*Medicamentos.*Medicamento de teste.*Dose: Dose cadastrada.*Receitas.*Documentos/);
  expect(html).toContain("Nenhum evento registrado");
});

it("shows an empty state for a record without saved medications", () => {
  expect(renderWithMedications([])).toContain("Nenhum medicamento registrado.");
});

it("shows the register action only with write permission", () => {
  expect(renderWithMedications([], true)).toContain("Registrar atendimento");
  expect(renderWithMedications([], false)).not.toContain("Registrar atendimento");
});
