import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import { DataGrid, DataGridRow, DataGridState } from "../../components/data-grid";
import { FilterGroup, FiltersDrawer } from "../../components/filters-drawer";
import { FiltersToolbar } from "../../components/filters-toolbar";
import { GridPagination } from "../../components/grid-pagination";
import { useGridPagination } from "../../components/use-grid-pagination";
import { toggleSelection } from "../../components/scroll-checklist";
import { EmptyState } from "../../components/ui";
import { MicrochipStatus } from "../../../shared/animal-contract.js";
import { AnimalTutorship } from "../../../shared/request-tutorship-contract.js";
import type { AnyRecord } from "../../types";
import type { ClinicalAnimalFilters, ClinicalAnimalList } from "../animal-services/animal-service-types";
import { ClinicalRecordDetail } from "./clinical-record-detail";

const emptyFilters: ClinicalAnimalFilters = { species: [], microchip: [], tutor: [] };
const microchipOptions = [
  { value: MicrochipStatus.CONFIRMED, label: "Confirmado" },
  { value: MicrochipStatus.DECLARED, label: "A conferir" },
  { value: MicrochipStatus.ABSENT, label: "Sem microchip" },
];
const tutorOptions = [
  { value: AnimalTutorship.WITH_TUTOR, label: "Com tutor" },
  { value: AnimalTutorship.WITHOUT_TUTOR, label: "Sem tutor" },
];

function ClinicalAnimalGrid({ query, municipalityId, onOpen }: {
  query: string; municipalityId: string; onOpen: (id: string) => void;
}) {
  const [filters, setFilters] = useState(emptyFilters);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: ClinicalAnimalList; error?: string } | null>(null);
  const term = query.trim();
  const queryKey = JSON.stringify([municipalityId, term, filters]);
  const { page, pageSize, setPage, setPageSize } = useGridPagination("animals", queryKey);
  const searchKey = JSON.stringify([queryKey, page, pageSize, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api.searchClinicalAnimals({ municipalityId, query: term, filters, page, pageSize }, controller.signal)
        .then((data) => { if (!controller.signal.aborted) setResult({ key: searchKey, data }); })
        .catch((failure) => { if (!controller.signal.aborted) setResult({ key: searchKey, error: apiErrorMessage(failure, "Não foi possível buscar os animais.") }); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [searchKey, municipalityId, term, filters, page, pageSize]);

  function toggle(group: keyof ClinicalAnimalFilters, value: string) {
    setFilters((previous) => ({ ...previous, [group]: toggleSelection(previous[group], value) }));
  }

  const current = result?.key === searchKey ? result : null;
  const data = current?.data;
  const counts = result?.data?.counts;
  const speciesOptions = [...new Set([...Object.keys(counts?.species || {}), ...filters.species])]
    .sort((a, b) => a.localeCompare(b, "pt-BR")).map((value) => ({ value, label: value }));
  const activeCount = Object.values(filters).flat().length;
  return <section className="data-grid-page tw:gap-3.5" aria-busy={!current}>
    <div className="tw:flex tw:justify-end">
      <FiltersToolbar sectionLabel="Registro de animais" activePillCount={activeCount} drawerOpen={drawerOpen}
        onOpenDrawer={() => setDrawerOpen(true)} onClearFilters={activeCount ? () => setFilters(emptyFilters) : undefined} />
    </div>
    {drawerOpen && <FiltersDrawer sectionLabel="Registro de animais" onClose={() => setDrawerOpen(false)}>
      <FilterGroup title="Espécie" options={speciesOptions} selected={filters.species} counts={counts?.species || {}} onToggle={(id) => toggle("species", id)} />
      <FilterGroup title="Microchip" options={microchipOptions} selected={filters.microchip} counts={counts?.microchip || {}} onToggle={(id) => toggle("microchip", id)} />
      <FilterGroup title="Tutor" options={tutorOptions} selected={filters.tutor} counts={counts?.tutor || {}} onToggle={(id) => toggle("tutor", id)} />
    </FiltersDrawer>}
    {!data?.items.length ? <DataGridState loading={!current} error={current?.error} retry={() => setAttempt((value) => value + 1)} />
      : <DataGrid label="Registro de animais" stickyHeader columns={["Protocolo de entrada", "Animal", "Espécie", "Microchip", "Tutor atual", "CPF"]}><tbody>
        {data.items.map((animal) => {
          const name = animal.name || "Animal sem nome";
          const microchip = animal.confirmedMicrochip || (animal.declaredMicrochip ? animal.declaredMicrochip + " · A conferir" : "Sem microchip");
          return <DataGridRow key={animal.id} label={`Abrir registro de ${name}`} onOpen={() => onOpen(animal.id)}>
            <td>{animal.entryProtocol ? `#${animal.entryProtocol}` : "—"}</td>
            <td>{name}</td><td>{animal.species || "—"}</td><td>{microchip}</td><td>{animal.tutorName || "Sem tutor informado"}</td><td>{animal.cpf || "—"}</td>
          </DataGridRow>;
        })}
      </tbody></DataGrid>}
    <GridPagination page={data?.page ?? page} pageSize={pageSize} total={data?.total || 0} setPage={setPage} setPageSize={setPageSize} busy={!current || Boolean(current.error)} />
  </section>;
}

export function ClinicalRecordView({ globalSearch = "", selectedMunicipalityId = "", municipalities = [], selectedAnimalId, onSelectAnimal }: {
  globalSearch?: string; selectedMunicipalityId?: string; municipalities?: AnyRecord[];
  selectedAnimalId: string; onSelectAnimal: (id: string) => void;
}) {
  if (!selectedMunicipalityId) return <EmptyState title="Selecione um município" text="Escolha a prefeitura no filtro do topo." />;
  const municipality = municipalities.find((row) => row.id === selectedMunicipalityId) || null;
  if (selectedAnimalId) return <ClinicalRecordDetail
    key={selectedAnimalId} animalId={selectedAnimalId} municipalityId={selectedMunicipalityId} municipality={municipality}
    onBack={() => onSelectAnimal("")} />;
  return <ClinicalAnimalGrid key={selectedMunicipalityId} query={globalSearch} municipalityId={selectedMunicipalityId}
    onOpen={onSelectAnimal} />;
}
