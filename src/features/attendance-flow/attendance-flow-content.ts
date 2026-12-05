export const attendanceFlowTitle = "Fluxo de atendimento";
export const attendanceFlowRule = "A grade de Procedimento recebe somente os animais com agenda confirmada, chegada registrada e peso aferido.";

interface FlowStep { label: string; branch?: string }
interface FlowStage { title: string; period: string; steps: FlowStep[] }

export const attendanceFlowStages: FlowStage[] = [
  { title: "Triagem e agenda", period: "Antes da data agendada", steps: [
    { label: "Receber solicitação e gerar protocolo" },
    { label: "Definir responsável e conferir documentos", branch: "Pendência: pedir correção e voltar à análise." },
    { label: "Confirmar agenda", branch: "Horário indisponível: escolher outro horário." },
  ] },
  { title: "Recepção e pesagem", period: "No dia do atendimento", steps: [
    { label: "Abrir Solicitações e selecionar Hoje" },
    { label: "Registrar chegada do animal", branch: "Ainda aguardando: esperar. Faltou: registrar Não compareceu. Mudou a data: reagendar." },
    { label: "Pesar o animal e salvar o peso" },
  ] },
  { title: "Procedimento", period: "Após a pesagem", steps: [
    { label: "Abrir a grade de Procedimento" },
    { label: "Realizar, registrar e validar o que foi feito" },
    { label: "Finalizar atendimento" },
  ] },
];
