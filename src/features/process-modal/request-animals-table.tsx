import { Fragment, useState, type ReactNode } from "react";
import { ScanLine, Trash2 } from "lucide-react";
import { ProcedureAction, isOpenProcedure } from "../../../shared/request-procedure-contract.js";
import { procedureReceptionVisit, receptionSlotKey } from "../../../shared/request-reception-contract.js";
import { displayScheduleDate } from "../../../shared/schedule-contract.js";
import { Button } from "../../components/button";
import { DataGrid } from "../../components/data-grid";
import type { AnyRecord } from "../../types";
import { processAnimalLabel, procedureStatusLabels } from "./process-labels";
import type { ProcessAnimal, ProcessProcedure, ProcedureTarget, ReceiveAction, ReceptionVisit } from "./process-types";
import { ReceptionFields } from "./request-reception";

export function RequestAnimalsTable({ request, animals, visits, readOnly, canRemove, canConfirmMicrochip, onSave, onRemove }: {
  request: AnyRecord; animals: ProcessAnimal[]; visits: ReceptionVisit[]; readOnly: boolean; canRemove: boolean;
  canConfirmMicrochip?: boolean;
  onSave: ReceiveAction; onRemove: (target: ProcedureTarget) => void;
}) {
  const [confirming, setConfirming] = useState<number | null>(null);
  const [confirmationError, setConfirmationError] = useState<{ animalIndex: number; message: string } | null>(null);

  async function confirmMicrochip(animalIndex: number) {
    if (confirming !== null) return;
    setConfirming(animalIndex);
    setConfirmationError(null);
    try {
      const result = await onSave(request, { action: ProcedureAction.CONFIRM_MICROCHIP, data: { animalIndex } }, "Microchip confirmado");
      if ("message" in result) setConfirmationError({ animalIndex, message: result.message });
    } finally {
      setConfirming(null);
    }
  }

  if (!animals.length) return <p className="prm-muted-note">Nenhum animal nesta solicitação.</p>;
  const distinctSlots = new Set(animals.flatMap(({ procedures }) => procedures.map(({ schedule }) => receptionSlotKey(schedule))).filter(Boolean));
  return <DataGrid label="Animais da solicitação" className="prm-reception-grid"
    columns={["Animal", "Procedimento solicitado", "Peso (kg)", "Ações"]}><tbody>
    {animals.map((animal, animalIndex) => {
      const groups = new Map<string, { visit?: ReceptionVisit; procedures: (ProcessProcedure | undefined)[] }>();
      for (const procedure of animal.procedures) {
        const slotKey = receptionSlotKey(procedure.schedule);
        const group = groups.get(slotKey);
        if (group) group.procedures.push(procedure);
        else groups.set(slotKey, { visit: procedureReceptionVisit(visits, animalIndex, procedure), procedures: [procedure] });
      }
      if (!groups.size) groups.set("", { procedures: [undefined] });
      const name = processAnimalLabel(animal, animalIndex);
      return [...groups].map(([slotKey, { visit, procedures }], groupIndex) => {
        const key = JSON.stringify([animal.id || animalIndex, slotKey]);
        const schedule = visit?.schedule || procedures[0]?.schedule;
        function rows(weight: ReactNode, receptionAction?: ReactNode) {
          return procedures.map((procedure, index) => <tr key={procedure?.requestTypeId ?? index}>
            {index === 0 && <td rowSpan={procedures.length}>
              <strong>{name}</strong>
              <div>{[animal.species, animal.sex].filter(Boolean).join(" · ")}</div>
              {groupIndex === 0 && (animal.confirmedMicrochip || animal.declaredMicrochip) && <small className="tw:flex tw:flex-wrap tw:items-center tw:gap-1 tw:text-ui-muted">
                {animal.confirmedMicrochip || `${animal.declaredMicrochip} · A conferir`}
                {!animal.confirmedMicrochip && animal.id && canConfirmMicrochip && <Button variant="icon" title="Confirmar microchip declarado"
                  aria-label={`Confirmar microchip de ${name}`} disabled={confirming !== null} onClick={() => void confirmMicrochip(animalIndex)}>
                  <ScanLine size={18} aria-hidden="true" />
                </Button>}
              </small>}
              {groupIndex === 0 && confirmationError?.animalIndex === animalIndex && <small className="field-error-message" role="alert">{confirmationError.message}</small>}
              {distinctSlots.size > 1 && schedule && <small className="tw:text-ui-muted">
                {[displayScheduleDate(schedule.date), schedule.slotTime, schedule.locationName].filter(Boolean).join(" · ")}
              </small>}
            </td>}
            <td>{procedure?.name || "—"}
              {procedure?.supplemental && <small className="tw:block tw:text-ui-muted">Complementar</small>}
              {procedure && !isOpenProcedure(procedure) && <small className="tw:block tw:text-ui-muted">{procedureStatusLabels[procedure.status]}</small>}
            </td>
            {index === 0 && <td rowSpan={procedures.length}>{weight}</td>}
            <td><div className="data-grid-actions tw:justify-end">
              {index === 0 && receptionAction}
              {procedure && canRemove && isOpenProcedure(procedure) && !visit?.record?.arrivedAt && <Button variant="iconDanger"
                title="Remover procedimento" aria-label={`Remover ${procedure.name} de ${name}`}
                onClick={() => onRemove({ animalIndex, requestTypeId: procedure.requestTypeId })}><Trash2 size={18} aria-hidden="true" /></Button>}
            </div></td>
          </tr>);
        }
        return visit ? <ReceptionFields key={key} request={request} visit={visit} readOnly={readOnly} onSave={onSave}>
          {rows}
        </ReceptionFields> : <Fragment key={key}>{rows("—")}</Fragment>;
      });
    })}
  </tbody></DataGrid>;
}
