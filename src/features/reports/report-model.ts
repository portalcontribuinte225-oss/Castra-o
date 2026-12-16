import { ProcedureStatus } from "../../../shared/request-procedure-contract.js";

export enum ReportMode {
  Request = "request", Animal = "animal", Procedure = "procedure", Tutor = "tutor",
}
export const modeLabels = {
  [ReportMode.Request]: "Por solicitação", [ReportMode.Animal]: "Por animal",
  [ReportMode.Procedure]: "Por procedimento", [ReportMode.Tutor]: "Por tutor",
};
export const outcomeLabels: Record<string, string> = {
  [ProcedureStatus.WAITING]: "Aguardando", [ProcedureStatus.SCHEDULED]: "Agendado",
  [ProcedureStatus.DONE]: "Realizado", [ProcedureStatus.NO_SHOW]: "Não compareceu",
  [ProcedureStatus.REJECTED]: "Indeferido", [ProcedureStatus.CANCELLED]: "Cancelado",
};

export const dates = {
  created: "Solicitação", scheduled: "Agendamento", performed: "Realização", closed: "Conclusão",
};
export type DateField = keyof typeof dates;
export const columns = {
  municipality: "Município", protocol: "Protocolo", created: "Abertura", tutor: "Tutor", cpf: "CPF",
  animal: "Animal", chip: "Microchip", chipState: "Situação do microchip", species: "Espécie", sex: "Sexo",
  breed: "Raça", size: "Porte", weightBand: "Faixa de peso", ownership: "Tutoria", tutorArea: "Bairro do tutor", animalArea: "Bairro do animal",
  type: "Procedimento", stage: "Etapa", result: "Resultado da solicitação", outcome: "Situação do procedimento",
  scheduled: "Agendamento", performed: "Realização", closed: "Conclusão",
  agenda: "Agenda", location: "Local", assignee: "Responsável", team: "Equipe", fee: "Taxa",
  amount: "Taxas previstas", requestCount: "Solicitações", animalCount: "Animais", procedureCount: "Procedimentos",
};
export type Column = keyof typeof columns;
export const defaults: Record<ReportMode, Column[]> = {
  request: ["protocol", "created", "tutor", "animalCount", "type", "stage", "result"],
  animal: ["animal", "chip", "species", "sex", "tutor", "animalArea", "requestCount"],
  procedure: ["protocol", "animal", "type", "scheduled", "outcome", "assignee"],
  tutor: ["tutor", "cpf", "tutorArea", "requestCount", "animalCount", "procedureCount"],
};

export const facets = ["species", "sex", "breed", "size", "weightBand", "ownership", "chipState", "tutorArea", "animalArea",
  "type", "outcome", "stage", "result", "agenda", "location", "assignee", "team", "fee"] as const;
export type Facet = typeof facets[number];
export const identifiers = { search: "Busca geral", protocol: "Protocolo", cpf: "CPF do tutor", tutor: "Nome do tutor", chip: "Microchip" };
export type Identity = keyof typeof identifiers;
export type ReportQuery = Record<Identity, string> & {
  reference: DateField; start: string; end: string; picks: Partial<Record<Facet, string[]>>;
};
export const emptyReportQuery: ReportQuery = {
  search: "", protocol: "", cpf: "", tutor: "", chip: "", start: "", end: "", reference: "created", picks: {},
};
export const unavailable = "Não informado";
export const free = "Gratuito";
export const charged = "Com taxa";
export const noTutor = "Sem tutor";
export const withTutor = "Com tutor";
export const chipLabels = { confirmed: "Confirmado", declared: "Informado a conferir", absent: "Sem microchip registrado" };
export const regular = "Agenda normal";
export const campaign = "Mutirão";
export interface ReportItem {
  request: string;
  animal: string;
  tutor: string;
  procedure: string;
  status: string;
  values: Record<Exclude<Column, "amount" | "requestCount" | "animalCount" | "procedureCount">, string>;
  feeText: string;
  chargeKey: string;
  itemCount: number;
  unidentifiedAnimal: boolean;
  estimated: DateField[];
  search: string;
  cpf: string;
}
export type ReportValue = string | number;
export interface ReportRow {
  key: string;
  items: ReportItem[];
  cells: Partial<Record<Column, ReportValue>>;
}
export function displayDate(day: string) {
  return day ? day.split("-").reverse().join("/") : "";
}
export const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function displayCell(key: Column, value: ReportValue | undefined) {
  if (key === "amount" && typeof value === "number") return money.format(value);
  if (key in dates && typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value)) return displayDate(value);
  return value === "" || value == null ? "—" : String(value);
}
export function maskCpf(value: string) {
  return `***.${value.slice(3, 6)}.${value.slice(6, 9)}-**`;
}
export function safeText(value: string) {
  return value.replace(/\d{3}[\s.-]*\d{3}[\s.-]*\d{3}[\s.-]*\d{2}/g, (match) => maskCpf(match.replace(/\D/g, "")));
}
