import test from "node:test";
import assert from "node:assert/strict";
import { emailUses } from "../../shared/email-uses-contract.js";
import { smsUses } from "../../shared/sms-uses-contract.js";
import { WHATSAPP_TEMPLATE_PREFIX, whatsappUses } from "../../shared/whatsapp-templates-contract.js";

const TITLES = [
  "Solicitação registrada", "Análise de documentos", "Agendamento confirmado", "Lembrete de procedimento", "Agendamento alterado", "Não comparecimento",
  "Atendimento concluído", "Solicitação indeferida", "Recuperação de senha", "Confirmação de contato", "Primeiro acesso", "Contato alterado",
];
const TEMPLATES = [
  "castracao_solicitacao_registrada", "castracao_documentos_analisados", "castracao_agendamento_confirmado", "castracao_lembrete_agendamento_procedimento",
  "castracao_agendamento_alterado",
  "castracao_nao_comparecimento", "castracao_atendimento_concluido", "castracao_solicitacao_indeferida", "castracao_codigo_recuperacao_senha",
  "castracao_codigo_confirmacao_contato", "castracao_codigo_acesso_solicitacao", "castracao_contato_alterado",
  "castracao_dados_tutor_alterados", "castracao_retomar_atendimento", "castracao_aviso_inatividade", "castracao_atendimento_encerrado",
  "castracao_convite_visita_adocao",
];

test("the channels share titles and order, the staff edit notice is available by e-mail and WhatsApp, and the desk template only by WhatsApp", () => {
  assert.deepEqual(smsUses.map(({ label }) => label), TITLES);
  assert.deepEqual(emailUses.map(({ label }) => label), [
    ...TITLES.slice(0, 8), "Credenciamento deferido", "Credenciamento indeferido", ...TITLES.slice(8), "Dados do tutor alterados",
  ]);
  assert.deepEqual(whatsappUses.map(({ label }) => label), [
    ...TITLES, "Dados do tutor alterados", "Retomar atendimento", "Aviso de inatividade", "Aviso de encerramento", "Convite para visita de adoção",
  ]);
});

test("each WhatsApp message has its own template name, including the single document review use", () => {
  assert.deepEqual(whatsappUses.map(({ namePart }) => `${WHATSAPP_TEMPLATE_PREFIX}${namePart}`), TEMPLATES);
  for (const uses of [smsUses, emailUses, whatsappUses]) assert.equal(uses.filter(({ key }) => /document/i.test(key)).length, 1);
});
