import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AdoptionStatus } from "../../../shared/adoption-contract.js";
import { DEFINED_BREED_TYPE } from "../../../shared/breed-options-contract.js";
import { AdoptionAnimalEditor } from "./adoption-animal-editor";
import { AdoptionConfirmation } from "./adoption-confirmation";
import { AdoptionDetailsDrawer } from "./adoption-details-drawer";
import { AdoptionScheduleDialog } from "./adoption-schedule-dialog";

it("collects the existing procedure animal fields at publication without asking its neighborhood", () => {
  const html = renderToStaticMarkup(<AdoptionAnimalEditor animal={null} speciesOptions={[]} breeds={[]} municipalityId="town"
    returnFocus={null} onClose={vi.fn()} onSaved={vi.fn()} />);
  for (const label of ["Identifique o animal", "Tem raça definida?", "Já tem microchip", "Já tomou vermífugo?", "As vacinas estão em dia?",
    "Já teve alguma doença?", "Come só ração?", "Descrição para a página pública"]) expect(html).toContain(label);
  expect(html).toMatch(/<input(?=[^>]*disabled="")(?=[^>]*aria-label="Número do microchip")[^>]*>/);
  expect(html).not.toContain("Cor da pelagem");
  expect(html).not.toContain("Em que bairro ele vive?");
});

it("edit preserves the old sex selection and renders confirmed microchip and breed details", () => {
  const animal = { id: "animal", name: "Mel", sex: "Femea", species: "Canino", age_months: 24, animalProfile: {
    breedType: DEFINED_BREED_TYPE, breedDescription: "Raça cadastrada anteriormente",
    hasChip: "Sim", microchip: "900000000000001", confirmedMicrochip: "900000000000001",
  } };
  const html = renderToStaticMarkup(<AdoptionAnimalEditor animal={animal} speciesOptions={[{ id: "dog", name: "Canino" }]}
    breeds={[{ id: "poodle", name: "Poodle", speciesId: "dog" }]} municipalityId="town"
    returnFocus={null} onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(html).toMatch(/<input(?=[^>]*checked="")(?=[^>]*value="Fêmea")[^>]*>/);
  expect(html).toMatch(/<input(?=[^>]*readonly="")(?=[^>]*value="900000000000001")[^>]*>/);
  expect(html).toContain("Raça cadastrada anteriormente");
  expect(html).toMatch(/<option value="years" selected="">Anos/);
});

it("offers WhatsApp only for the selected interest and keeps the agenda out of the visit workflow", () => {
  const render = (phone: string, canManageAdoptions = true) => renderToStaticMarkup(<AdoptionDetailsDrawer animal={{
    name: "Mel", status: AdoptionStatus.IN_PROGRESS, selected_interest_id: "chosen",
    interests: [{ id: "chosen", name: "Maria", phone }, { id: "other", name: "Ana", phone: "(48) 99999-1234" }],
  }} drawerLayer={{ current: null }} canManageAdoptions={canManageAdoptions} isLoadingInterests={false} isRemovingInterest={false}
    interestsError="" visitError="" processBusy={false} canScheduleProcedure procedureProtocol=""
    onEdit={vi.fn()} onClose={vi.fn()} onConfirm={vi.fn()} onStart={vi.fn()} onCancel={vi.fn()} onResend={vi.fn()}
    onScheduleProcedure={vi.fn()} onRemoveInterest={vi.fn()} />);
  const html = render("+55 (48) 99999-5678");
  expect(html).toContain('href="https://wa.me/5548999995678"');
  expect(html).not.toContain("5548999991234");
  expect(html).not.toContain("Marcar visita");
  expect(html).not.toContain("Agendar procedimento");
  expect(html).toContain("Concluir adoção");
  expect(render("48 123")).not.toContain("https://wa.me");
  expect(render("(48) 99999-5678", false)).not.toContain("https://wa.me");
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

it("uses the request procedure multiselect and puts the hour control beside the calendar month", () => {
  const html = renderToStaticMarkup(<AdoptionScheduleDialog detail="Mel" municipalityId="town"
    procedures={[{ id: "castration", name: "Castração" }, { id: "vaccine", name: "Vacinação" }]}
    onClose={vi.fn()} onSave={vi.fn()} />);
  expect(html).toContain('aria-label="Procedimentos: Selecione os procedimentos"');
  expect(html).toContain("public-schedule-picker is-compact");
  expect(html).toMatch(/sched-month-selector.*aria-label="Horário".*calendar-availability/);
});
