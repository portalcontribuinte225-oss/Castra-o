import { NotificationEvent } from "../../../shared/notification-contract.js";
import { isWhatsappTemplateUsable, templateFields, WhatsappTemplateField } from "../../../shared/whatsapp-templates-contract.js";
import { resolveActiveTemplate } from "./whatsapp-active-templates.js";
import { describeGraphTemplate, fetchGraphTemplates } from "./whatsapp-graph-templates.js";

const use = NotificationEvent.REQUEST_REGISTERED;
const registrationTemplate = {
  name: "castracao_confirmacao_cadastro",
  language: "pt_BR",
  use,
  fields: [
    WhatsappTemplateField.TUTOR_NAME, WhatsappTemplateField.PROTOCOL,
    WhatsappTemplateField.SCHEDULE_DATE, WhatsappTemplateField.SCHEDULE_TIME,
  ],
};

export async function resolveWhatsappTestTemplate(municipalityId, runtime) {
  const active = await resolveActiveTemplate(municipalityId, use);
  if (!runtime.wabaId) return active.ok ? active.template : null;

  const catalog = (await fetchGraphTemplates(runtime)).map(describeGraphTemplate);
  if (active.ok) {
    const { name, language, fields } = active.template;
    const configured = catalog.find((entry) => entry?.name === name && entry.language === language);
    if (isWhatsappTemplateUsable(configured, use, { use, fields })) return { ...active.template, bodyText: configured.bodyText };
  }

  const registeredNotices = catalog.filter((entry) => isWhatsappTemplateUsable(entry, use));
  const standard = registeredNotices.find((entry) => entry.language === registrationTemplate.language) || registeredNotices[0];
  if (standard) return { name: standard.name, language: standard.language, bodyText: standard.bodyText, fields: templateFields(use) };

  // The approved registration confirmation uses four different positions from the current standard notice.
  const { name, language, fields } = registrationTemplate;
  const existing = catalog.find((entry) => entry?.name === name && entry.language === language);
  return isWhatsappTemplateUsable(existing, use, registrationTemplate) ? { name, language, fields, bodyText: existing.bodyText } : null;
}
