import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigSelectField, EmptyState } from "../../components/ui";
import type { AnyRecord } from "../../types";
import type { ClinicalAnimalList } from "../animal-services/animal-service-types";
import { ClinicalRecordDetail } from "./clinical-record-detail";

const filters = [{ value: "", label: "Todos" }, { value: "confirmed", label: "Com microchip confirmado" },
  { value: "unconfirmed", label: "Sem microchip confirmado" }];

function ClinicalAnimalGrid({ query, municipalityId, onOpen }: {
  query: string; municipalityId: string; onOpen: (id: string) => void;
}) {
  const [chipFilter, setChipFilter] = useState("");
  const [page, setPage] = useState<{ key: string; cursors: string[] }>({ key: "", cursors: [""] });
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: ClinicalAnimalList; error?: string } | null>(null);
  const filterKey = JSON.stringify([municipalityId, query.trim(), chipFilter]);
  const cursors = page.key === filterKey ? page.cursors : [""];
  const cursor = cursors[cursors.length - 1] || "";
  const searchKey = JSON.stringify([filterKey, cursor, attempt]);

  useEffect(() => { setPage({ key: filterKey, cursors: [""] }); }, [filterKey]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api.searchClinicalAnimals({ municipalityId, query: query.trim(), microchip: chipFilter, cursor }, controller.signal)
        .then((data) => { if (!controller.signal.aborted) setResult({ key: searchKey, data }); })
        .catch((failure) => { if (!controller.signal.aborted) setResult({ key: searchKey, error: apiErrorMessage(failure, "Não foi possível buscar os animais.") }); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [searchKey, municipalityId, query, cursor, chipFilter]);

  const current = result?.key === searchKey ? result : null;
  const next = current?.data?.nextCursor;
  return <Card as="section" className="tw:grid tw:gap-3 tw:p-4" aria-busy={!current}>
    <div className="tw:max-w-xs">
      <ConfigSelectField label="Microchip" value={chipFilter} options={filters} onChange={setChipFilter} />
    </div>
    {!current && <p role="status">Carregando animais...</p>}
    {current?.error && <div className="tw:grid tw:gap-2">
      <p role="alert" className="form-error">{current.error}</p>
      <Button onClick={() => setAttempt((i) => i + 1)}>Tentar novamente</Button>
    </div>}
    {current?.data && !current.data.animals.length && <EmptyState title="Nenhum animal encontrado" text="Revise a busca ou o filtro de microchip." />}
    {current?.data && current.data.animals.length > 0 && <div className="tw:overflow-x-auto">
      <table className="tw:w-full tw:text-left">
        <thead><tr>{["Animal", "Espécie", "Microchip", "Tutor atual", "CPF"].map((label) =>
          <th key={label} scope="col" className="tw:border-b tw:p-2">{label}</th>)}</tr></thead>
        <tbody>{current.data.animals.map((animal) => <tr key={animal.id} className="tw:border-b">
          <td className="tw:p-2"><Button variant="outline" onClick={() => onOpen(animal.id)}>{animal.name || "Animal sem nome"}</Button></td>
          <td className="tw:p-2">{animal.species || "—"}</td>
          <td className="tw:p-2">{animal.confirmedMicrochip || (animal.declaredMicrochip ? animal.declaredMicrochip + " · Declarado" : "Sem microchip")}</td>
          <td className="tw:p-2">{animal.tutorName || "Sem tutor informado"}</td>
          <td className="tw:p-2">{animal.cpf || "—"}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {(next || cursors.length > 1) && <nav className="tw:flex tw:gap-2" aria-label="Páginas de animais">
      <Button variant="outline" disabled={!current || cursors.length === 1} onClick={() => setPage({ key: filterKey, cursors: cursors.slice(0, -1) })}>Anterior</Button>
      <Button variant="outline" disabled={!next} onClick={() => { if (next) setPage({ key: filterKey, cursors: [...cursors, next] }); }}>Próxima</Button>
    </nav>}
  </Card>;
}

export function ClinicalRecordView({ globalSearch = "", selectedMunicipalityId = "", municipalities = [], currentUser }: {
  globalSearch?: string; selectedMunicipalityId?: string; municipalities?: AnyRecord[]; currentUser?: { professionalRegistry?: string };
}) {
  const [selection, setSelection] = useState({ municipalityId: "", animalId: "" });
  useEffect(() => { setSelection({ municipalityId: selectedMunicipalityId, animalId: "" }); }, [selectedMunicipalityId]);
  if (!selectedMunicipalityId) return <EmptyState title="Selecione um município" text="Escolha a prefeitura no filtro do topo." />;
  const municipality = municipalities.find((row) => row.id === selectedMunicipalityId) || null;
  if (selection.animalId && selection.municipalityId === selectedMunicipalityId) return <ClinicalRecordDetail
    key={selection.animalId} animalId={selection.animalId} municipalityId={selectedMunicipalityId} municipality={municipality}
    professionalRegistry={currentUser?.professionalRegistry} onBack={() => setSelection({ municipalityId: "", animalId: "" })} />;
  return <ClinicalAnimalGrid key={selectedMunicipalityId} query={globalSearch} municipalityId={selectedMunicipalityId}
    onOpen={(animalId) => setSelection({ municipalityId: selectedMunicipalityId, animalId })} />;
}
