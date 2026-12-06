import { ProcedureStatus } from "../../../shared/request-procedure-contract.js";
import type { ProcessAnimal } from "./process-types";

export enum ProcessTab {
  ATTACHMENTS = "anexos",
  SPECIAL = "solicitacao",
  TRIAGE_RECEPTION = "triagem-recepcao",
  TUTOR = "tutor",
  HISTORY = "historico",
}

export const procedureStatusLabels: Record<string, string> = {
  [ProcedureStatus.WAITING]: "Pendente",
  [ProcedureStatus.SCHEDULED]: "Agendado",
  [ProcedureStatus.DONE]: "Realizado",
  [ProcedureStatus.NO_SHOW]: "Não compareceu",
  [ProcedureStatus.REJECTED]: "Indeferido",
  [ProcedureStatus.REMOVED]: "Removido",
  [ProcedureStatus.CANCELLED]: "Cancelado",
};

export const processAnimalLabel = (animal: ProcessAnimal, index: number) => animal.name || `Animal ${index + 1}`;
