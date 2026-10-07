/** Link wa.me con mensaje prellenado; el barbero lo envía desde su propio WhatsApp. */
export function whatsappLink(phoneE164: string, message: string): string {
  return `https://wa.me/${phoneE164.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

type MessageData = { clientName: string; businessName: string; serviceName: string; when: string };

export function confirmationMessage({ clientName, businessName, serviceName, when }: MessageData): string {
  return `Hola ${clientName}! Tu hora en ${businessName} quedó confirmada: ${serviceName}, ${when}. ¡Te esperamos!`;
}

export function reminderMessage({ clientName, businessName, serviceName, when }: MessageData): string {
  return `Hola ${clientName}! Te recordamos tu hora en ${businessName}: ${serviceName}, ${when}. ¿Nos confirmas?`;
}
