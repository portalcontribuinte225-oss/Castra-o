import { Trash2 } from "lucide-react";
import { isOpenProcedure } from "../../../shared/request-procedure-contract.js";
import { receptionVisits } from "../../../shared/request-reception-contract.js";
import { Button } from "../../components/button";
import { DataGrid } from "../../components/data-grid";
import type { AnyRecord } from "../../types";
import { processAnimalLabel, procedureStatusLabels } from "./process-labels";
import type { ProcessAnimal, ProcedureTarget, ReceiveAction, ReceptionVisit } from "./process-types";
import { ReceptionFields } from "./request-reception";

export function RequestAnimalsTab({ request, animals, readOnly, canRemove, onSave, onRemove }: {
  request: AnyRecord; animals: ProcessAnimal[]; readOnly: boolean; canRemove: boolean; onSave: ReceiveAction; onRemove: (target: ProcedureTarget) => void;
}) {
  const visits: ReceptionVisit[] = receptionVisits(request, animals);
  if (!animals.length) return <p className="prm-muted-note">Nenhum animal nesta solicitação.</p>;
  return <DataGrid label="Animais da solicitação" columns={["Animal", "Procedimentos", "Recepção"]}><tbody>
    {animals.map((animal, animalIndex) => <tr key={animal.id || animalIndex}>
      <td><strong>{processAnimalLabel(animal, animalIndex)}</strong><div>{[animal.species, animal.sex].filter(Boolean).join(" · ")}</div></td>
      <td>{animal.procedures.map((procedure) => <div className="data-grid-actions" key={procedure.requestTypeId}>
        <span>{procedure.name} · {procedureStatusLabels[procedure.status]}</span>
        {canRemove && isOpenProcedure(procedure) && <Button variant="iconDanger" title="Remover procedimento" aria-label={`Remover ${procedure.name} de ${processAnimalLabel(animal, animalIndex)}`}
          onClick={() => onRemove({ animalIndex, requestTypeId: procedure.requestTypeId })}><Trash2 size={16} aria-hidden="true" /></Button>}
      </div>)}</td>
      <td>{visits.filter((visit) => visit.animalIndex === animalIndex).map((visit) => <ReceptionFields key={visit.slotKey} request={request} visit={visit} readOnly={readOnly} onSave={onSave} />)}</td>
    </tr>)}
  </tbody></DataGrid>;
}
