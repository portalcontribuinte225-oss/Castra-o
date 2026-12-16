export const weekdayNames = Object.freeze(["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"]);
export const brazilZones = Object.freeze([
  "America/Sao_Paulo", "America/Araguaina", "America/Bahia", "America/Belem", "America/Boa_Vista", "America/Campo_Grande",
  "America/Cuiaba", "America/Eirunepe", "America/Fortaleza", "America/Maceio", "America/Manaus", "America/Noronha",
  "America/Porto_Velho", "America/Recife", "America/Rio_Branco", "America/Santarem",
]);

export function defaultHours() {
  return {
    enabled: false, timeZone: brazilZones[0], allowQueueOutsideHours: true,
    weekdays: weekdayNames.map((_, index) => ({
      open: index > 0 && index < 6, start: "08:00", end: "17:00", breakStart: "", breakEnd: "",
    })),
    holidays: [],
  };
}

const time = (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const date = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

export function hoursError(hours) {
  if (typeof hours?.enabled !== "boolean" || typeof hours.allowQueueOutsideHours !== "boolean" || !brazilZones.includes(hours.timeZone)
    || !Array.isArray(hours.weekdays) || hours.weekdays.length !== 7 || !Array.isArray(hours.holidays)) return "Expediente inválido.";
  for (const day of hours.weekdays) {
    if (typeof day?.open !== "boolean" || !time(day.start) || !time(day.end) || day.start >= day.end) return "O início deve ser anterior ao fim do expediente.";
    if (day.breakStart === "" && day.breakEnd === "") continue;
    if (!time(day.breakStart) || !time(day.breakEnd) || day.breakStart <= day.start || day.breakEnd >= day.end || day.breakStart >= day.breakEnd) {
      return "Informe um intervalo completo dentro do expediente.";
    }
  }
  if (hours.enabled && !hours.weekdays.some((day) => day.open)) return "Selecione pelo menos um dia de funcionamento.";
  for (const period of hours.holidays) {
    if (!date(period?.start) || !date(period.end) || period.start > period.end) return "Confira o início e o fim dos feriados e recessos.";
  }
  return "";
}
