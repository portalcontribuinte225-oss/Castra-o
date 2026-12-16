import { DeliveryCode } from "../../../../shared/notification-contract.js";

const deliveryCodeLabels = Object.freeze({
  [DeliveryCode.WHATSAPP_PRIVATE_DATA]: "Envio bloqueado. Remova dados de documentos, cartão ou dados bancários.",
  [DeliveryCode.WHATSAPP_OPT_OUT]: "O contato cancelou os avisos por WhatsApp.",
  [DeliveryCode.WHATSAPP_PAUSED]: "Envio pausado após alerta da Meta. Confira a Central de Atendimento.",
  [DeliveryCode.WHATSAPP_DUPLICATE]: "Este aviso já foi solicitado nos últimos 10 minutos.",
  [DeliveryCode.WHATSAPP_NO_CONSENT]: "Não há autorização para retomar a conversa por WhatsApp.",
  [DeliveryCode.NOT_CONFIGURED]: "Credenciais ou template do canal incompletos.",
  [DeliveryCode.INVALID_CREDENTIALS]: "Credencial do provedor inválida.",
  [DeliveryCode.INSUFFICIENT_BALANCE]: "Saldo de SMS insuficiente.",
  [DeliveryCode.INVALID_RESPONSE]: "Não foi possível confirmar o aceite da mensagem.",
  [DeliveryCode.INVALID_RECIPIENT]: "Contato de destino ausente ou inválido.",
  [DeliveryCode.RATE_LIMITED]: "Limite de envio atingido. Tente novamente mais tarde.",
  [DeliveryCode.PROVIDER_REJECTED]: "O provedor recusou o envio da mensagem.",
  [DeliveryCode.TIMEOUT]: "O prazo disponível para envio foi excedido.",
  [DeliveryCode.TRANSPORT_FAILED]: "Não foi possível conectar ao provedor de mensagens.",
  [DeliveryCode.PREPARATION_FAILED]: "Não foi possível preparar o envio da mensagem.",
  [DeliveryCode.CHANNEL_DISABLED]: "Canal desativado para o município.",
  [DeliveryCode.QUOTA_UNAVAILABLE]: "Envio indisponível por contrato ou cota municipal.",
  [DeliveryCode.TEMPLATE_UNAVAILABLE]: "Template do WhatsApp indisponível: não está aprovado, foi pausado, desativado ou alterado.",
});

export function knownDeliveryCode(code) {
  return typeof code === "string" && Object.hasOwn(deliveryCodeLabels, code);
}

export function deliveryFailure(status, code) {
  const safeCode = knownDeliveryCode(code) ? code : DeliveryCode.TRANSPORT_FAILED;
  return { status, code: safeCode, reason: deliveryCodeLabels[safeCode] };
}
