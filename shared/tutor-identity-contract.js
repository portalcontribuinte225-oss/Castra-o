export const TUTOR_NAME_MIN_LENGTH = 2;
export const TUTOR_NAME_MAX_LENGTH = 160;

// The tutor's name of a request, as the public form, the staff and the WhatsApp Flow ask for it.
/** @returns {string} */
export function validateTutorName(name) {
  const length = String(name || "").trim().length;
  return length < TUTOR_NAME_MIN_LENGTH || length > TUTOR_NAME_MAX_LENGTH
    ? `Informe o nome do tutor com ${TUTOR_NAME_MIN_LENGTH} a ${TUTOR_NAME_MAX_LENGTH} caracteres.` : "";
}
