// The WhatsApp Flow of the procedure request (flow/flow_final.json): its screens, the actions each one sends and the answers it offers.
// These names are the Flow's own and must match its JSON exactly.
export const FlowScreen = Object.freeze({
  START: "INICIO",
  TUTOR: "TUTOR",
  CONTACT: "CONTATO",
  ADDRESS: "ENDERECO",
  NOTICES: "AVISOS",
  ANIMAL: "ANIMAL",
  SCHEDULE: "AGENDA",
  PHOTO: "FOTO",
  DOCUMENT: "DOCUMENTO",
  DOCUMENT_REVIEW: "DOC_REVISAO",
  DECLARATION: "DECLARACAO",
  DECLARATION_TEXT: "DECLARACAO_TEXTO",
  RESCHEDULE: "REAGENDAR",
  DONE: "CONCLUIDO",
  UNAVAILABLE: "INDISPONIVEL",
});

// The `action` of a request the Meta sends to the endpoint.
export const FlowRequestAction = Object.freeze({ PING: "ping", INIT: "INIT", DATA_EXCHANGE: "data_exchange", BACK: "BACK" });

// The `acao` a screen puts in its data_exchange payload.
export const FlowAction = Object.freeze({
  START_CONTINUE: "inicio_continuar",
  TUTOR_CONTINUE: "tutor_continuar",
  CONTACT_CONTINUE: "contato_continuar",
  ADDRESS_FIND_CEP: "endereco_buscar_cep",
  ADDRESS_CONTINUE: "endereco_continuar",
  ADDRESS_SKIP: "endereco_pular",
  NOTICES_CONTINUE: "avisos_continuar",
  ANIMAL_PROCEDURES: "animal_procedimentos",
  ANIMAL_SPECIES: "animal_especie",
  ANIMAL_SAVE: "animal_salvar",
  ANIMAL_LIST: "animal_lista",
  SCHEDULE_MONTH: "agenda_mes",
  SCHEDULE_DATE: "agenda_data",
  SCHEDULE_CONTINUE: "agenda_continuar",
  PHOTO_CONTINUE: "foto_continuar",
  DOCUMENT_CONTINUE: "doc_continuar",
  DOCUMENT_SKIP: "doc_pular",
  DOCUMENT_REVIEW_CONTINUE: "doc_revisao_continuar",
  SUBMIT: "enviar",
  RESCHEDULE_MONTH: "reagendar_mes",
  RESCHEDULE_DATE: "reagendar_data",
  RESCHEDULE_CONTINUE: "reagendar_continuar",
});

// The choices of the animals' list.
export const AnimalListAction = Object.freeze({
  ADD: "adicionar", REPEAT: "repetir", APPLY_TO_ALL: "aplicar_todos", EDIT: "editar", REMOVE: "remover", CONTINUE: "continuar",
});

export const NoticesAnswer = Object.freeze({ YES: "avisos_sim", NO: "avisos_nao" });
// The yes/no answers of the animal's health questions and of "Come só ração?".
export const FlowYesNo = Object.freeze({ YES: "sim", NO: "nao" });

// HTTP statuses the Meta reads from the endpoint (Data API 3.0).
export const FlowHttpStatus = Object.freeze({ DECRYPTION_FAILED: 421, INVALID_TOKEN: 427, INVALID_SIGNATURE: 432 });
// Why the endpoint refused a request or answered late, as the log says it (never anything about the person).
export const FlowRefusal = Object.freeze({
  SIGNATURE_INVALID: "signature_invalid",
  DECRYPTION_FAILED: "decryption_failed",
  TOKEN_UNKNOWN: "token_unknown",
  TOKEN_EXPIRED: "token_expired",
  SLOW_RESPONSE: "slow_response",
});
// The Meta waits 10 seconds for an answer; past this time the log warns before it becomes a timeout.
export const FLOW_SLOW_RESPONSE_MS = 8000;
// Where the Flow's data endpoint answers in this system, after the public address.
export const FLOW_ENDPOINT_PATH = "/api/whatsapp/flow";
// The status of a Flow that may be sent to citizens.
// Only this published asset and the matching municipality can opt a new session into the schedule-first contract.
export const FUNDAI_FLOW_ID = "1521121836500658";
export { FUNDAI_SLUG } from "../../../../shared/adoption-contract.js";
export const NO_BREED_ID = "sem_raca_definida";
export const FLOW_PUBLISHED_STATUS = "PUBLISHED";

export const FLOW_SESSION_HOURS = 72;
export const isFlowId = (value) => typeof value === "string" && /^\d{5,30}$/.test(value);
// The Meta's limits: options of a CheckboxGroup or RadioButtonsGroup, of a Dropdown, and the length of their texts.
export const MAX_FLOW_CHOICES = 20;
export const MAX_FLOW_DROPDOWN_OPTIONS = 200;
export const MAX_OPTION_TITLE = 30;
export const MAX_FIELD_ERROR = 30;
export const MAX_TEXT_BODY = 4096;
export const MAX_DOCUMENT_TITLE = 80;
// What the endpoint waits for each outside call, so the whole answer fits in the Meta's 10 seconds.
export const FlowDeadline = Object.freeze({ AI_MS: 5000, CEP_MS: 3000, MEDIA_MS: 3000 });
