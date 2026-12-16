// The settings of the WhatsApp service desk of a municipality ("Central de atendimento"), kept in one config row of its own.
export const ATTENDANCE_SETTINGS_CONFIG_KEY = "attendance_settings";

// The options every START menu has: the procedure request (the form, or the portal without one) and the way to a person, which is
// always the last one and always waits in the triage queue.
export const AttendanceMenuFixedOption = Object.freeze({
  PROCEDURES: "request_procedures",
  ATTENDANT: "talk_to_attendant",
});

// Meta's limits for a list message: ten rows, each title with up to 24 characters.
export const ATTENDANCE_MENU_MAX_OPTIONS = 10;
export const ATTENDANCE_MENU_NAME_MAX_LENGTH = 24;
// The tags one attendance may carry.
export const ATTENDANCE_TAGS_MAX = 10;

const OPTION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const SECTOR_ID_MAX_LENGTH = 120;
const FIXED_OPTIONS = new Set(Object.values(AttendanceMenuFixedOption));

// The menu of a municipality that never changed it. Every option without a sector waits in the triage queue.
export const DEFAULT_ATTENDANCE_MENU = Object.freeze([
  { id: AttendanceMenuFixedOption.PROCEDURES, name: "Solicitar procedimento", sectorId: null },
  { id: "castration", name: "Castração", sectorId: null },
  { id: "adoption", name: "Adoção", sectorId: null },
  { id: AttendanceMenuFixedOption.ATTENDANT, name: "Falar com atendente", sectorId: null },
].map((option) => Object.freeze(option)));

export function isFixedMenuOption(id) {
  return FIXED_OPTIONS.has(id);
}

// Two names are the same option (and the same tag) when they differ only in case or in the spaces around them.
export function menuNameKey(name) {
  return String(name ?? "").trim().toLocaleLowerCase("pt-BR");
}

export function activeMenuOptions(menu, procedures) {
  const catalog = new Map(procedures.map(type => [type.id, type]));
  return menu.filter(option => option.active !== false && (!option.procedureId || catalog.has(option.procedureId)))
    .map(option => {
      const procedure = catalog.get(option.procedureId);
      return procedure ? { ...option, procedureName: procedure.name, charged: Boolean(procedure.charged) } : option;
    });
}

// Keep long titles and per-option details visible by using a list when buttons would lose information.
export function replyButtons(rows) {
  if (!rows.length || rows.length > 3 || rows.some(row => row.title.length > 20 || row.description)) return null;
  return rows.map(({ id, title }) => ({ type: "reply", reply: { id, title } }));
}

// These labels are for the FUNDAI greeting only. Keep names, routing ids and desk tags as configured.
export function welcomeButtons(menu) {
  const names = new Set(menu.map(option => menuNameKey(option.name)));
  return replyButtons(menu.map(({ id, name }) => {
    let title = name;
    if (name === "Castração") title = "🐾 Castração";
    if (name === "Adoção") title = "🏠 Adoção";
    if (id === AttendanceMenuFixedOption.ATTENDANT && name === "Falar com atendente") title = "💬 Chamar atendente";
    // A custom option may already use the proposed title. Never send duplicate button titles.
    return { id, title: names.has(menuNameKey(title)) ? name : title };
  }));
}

// The preview and outgoing list use the same presentation. Never change a routing ID
// or discard a configured name to make an icon fit.
export const DEMO_WHATSAPP_HEADER = "Proteção Animal • Aether";
export const DEMO_WHATSAPP_WELCOME = "Olá! 👋 Você está na *demonstração da Aether*.\n\n"
  + "📅 Agende um serviço para o seu animal.\n🏠 Conheça os animais para adoção.\n💬 Fale com um atendente.\n\n"
  + "Use apenas dados fictícios.\nToque em *Ver serviços* para começar.";

function procedureLabel(name) {
  switch (menuNameKey(name)) {
    case "castração": return ["🐾", "Cirurgia para evitar filhotes"];
    case "vacinação antirrábica": return ["💉", "Vacina contra a raiva"];
    case "remoção de tumor": return ["🩺", "Cirurgia para retirar um tumor"];
    case "esterilização de animal de rua": return ["🐕", "Castração de um animal de rua"];
    default: return ["📅", "Escolha o dia e o horário"];
  }
}

export function welcomeSections(menu) {
  const names = new Set(menu.map(item => menuNameKey(item.name)));
  const sections = [];
  for (const item of menu) {
    const { id, name, procedureName, charged, adoptionGallery } = item;
    const booking = Boolean(procedureName || id === AttendanceMenuFixedOption.PROCEDURES);
    const section = booking ? "Agendar procedimento" : "Outros serviços";
    if (sections.at(-1)?.title !== section) sections.push({ title: section, rows: [] });
    let icon = "";
    let description = "";
    if (procedureName) {
      const [symbol, hint] = procedureLabel(procedureName);
      icon = symbol;
      const detail = menuNameKey(name) === menuNameKey(procedureName) ? hint : procedureName;
      description = (charged ? "Com taxa" : "Gratuito") + " · " + detail;
    } else if (adoptionGallery) {
      icon = "🏠";
      description = "Conheça os animais disponíveis para adoção";
    } else if (id === AttendanceMenuFixedOption.ATTENDANT) {
      icon = "💬";
      description = "Converse com a equipe de atendimento";
    } else if (booking) {
      icon = "📅";
      description = "Consulte a lista de procedimentos";
    }
    const decorated = icon + " " + name;
    const title = icon && decorated.length <= ATTENDANCE_MENU_NAME_MAX_LENGTH && !names.has(menuNameKey(decorated)) ? decorated : name;
    const row = { id, title };
    if (description) row.description = description.length > 72 ? description.slice(0, 71).replace(/[\uD800-\uDBFF]$/, "") + "…" : description;
    sections.at(-1).rows.push(row);
  }
  return sections;
}

function readOption(option, { ids, names, activeSectorIds }) {
  if (!option || typeof option !== "object") return { error: "Opção do menu inválida." };
  const id = typeof option.id === "string" ? option.id : "";
  if (!OPTION_ID_PATTERN.test(id) || ids.has(id)) return { error: "Opção do menu inválida." };
  const name = typeof option.name === "string" ? option.name.trim() : "";
  if (!name) return { error: "Dê um nome a cada opção do menu." };
  if (name.length > ATTENDANCE_MENU_NAME_MAX_LENGTH) return { error: `Use até ${ATTENDANCE_MENU_NAME_MAX_LENGTH} caracteres no nome de cada opção.` };
  if (names.has(menuNameKey(name))) return { error: `Já existe uma opção chamada "${name}".` };
  // The fixed options never choose where they go; the others go to the triage queue (null) or to an active sector.
  const sectorId = isFixedMenuOption(id) || option.sectorId === null || option.sectorId === undefined || option.sectorId === "" ? null : option.sectorId;
  const knownSector = typeof sectorId === "string" && sectorId.length <= SECTOR_ID_MAX_LENGTH && (!activeSectorIds || activeSectorIds.has(sectorId));
  if (sectorId !== null && !knownSector) return { error: `Escolha a Triagem ou um setor ativo para "${name}".` };
  const optionData = { id, name, sectorId };
  if (option.active === false && id !== AttendanceMenuFixedOption.ATTENDANT) optionData.active = false;
  if (option.adoptionGallery != null) {
    if (option.adoptionGallery !== true || isFixedMenuOption(id) || sectorId || option.procedureId != null) {
      return { error: "A página de adoção não pode ser vinculada a um setor ou procedimento." };
    }
    optionData.adoptionGallery = true;
  }
  if (option.procedureId != null) {
    if (isFixedMenuOption(id) || sectorId || typeof option.procedureId !== "string" || !option.procedureId.trim()) {
      return { error: `Escolha um procedimento para "${name}".` };
    }
    optionData.procedureId = option.procedureId;
  }
  return { option: optionData };
}

// The menu as it may be saved. With the active sectors of the municipality, a sector of an option must be one of them; reading a
// stored menu skips that check, because a sector turned off later only sends its option to the triage queue.
export function validateAttendanceMenu(value, { activeSectorIds = null } = {}) {
  if (!Array.isArray(value) || value.length < FIXED_OPTIONS.size) return { error: "Envie as opções do menu." };
  if (value.length > ATTENDANCE_MENU_MAX_OPTIONS) return { error: `O menu pode ter até ${ATTENDANCE_MENU_MAX_OPTIONS} opções.` };
  const ids = new Set();
  const names = new Set();
  const menu = [];
  for (const entry of value) {
    const { option, error } = readOption(entry, { ids, names, activeSectorIds });
    if (error) return { error };
    ids.add(option.id);
    names.add(menuNameKey(option.name));
    menu.push(option);
  }
  if (![...FIXED_OPTIONS].every((id) => ids.has(id))) return { error: "As opções fixas do menu não podem ser apagadas." };
  if (menu[menu.length - 1].id !== AttendanceMenuFixedOption.ATTENDANT) return { error: `"${menu.find(({ id }) => id === AttendanceMenuFixedOption.ATTENDANT).name}" fica sempre por último.` };
  return { menu };
}

// The menu of the stored settings; settings never saved (or unreadable) give the default menu.
export function readAttendanceMenu(settings) {
  const stored = settings && typeof settings === "object" && !Array.isArray(settings) ? settings.menu : undefined;
  return validateAttendanceMenu(stored).menu ?? DEFAULT_ATTENDANCE_MENU.map((option) => ({ ...option }));
}
