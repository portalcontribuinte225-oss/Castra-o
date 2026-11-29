import crypto from "node:crypto";

export const MUNICIPALITY_ID = "11111111-1111-4111-8111-111111111111";
export const SESSION_PHONE = "11987654321";
export const VALID_CPF = "52998224725";
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=", "base64");
const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("base64");

// A request of the Meta to the Flow's endpoint: the payload sealed with AES-GCM and the AES key with the public RSA key.
export function sealFlowRequest(payload, publicKey) {
  const aesKey = crypto.randomBytes(16);
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-128-gcm", aesKey, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final(), cipher.getAuthTag()]);
  const body = {
    encrypted_flow_data: data.toString("base64"),
    encrypted_aes_key: crypto.publicEncrypt({ key: publicKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, aesKey).toString("base64"),
    initial_vector: iv.toString("base64"),
  };
  return { body, aesKey, iv };
}

// What the Meta does with the endpoint's answer: opens it with the same key and the IV flipped.
export function openFlowResponse(text, { aesKey, iv }) {
  const data = Buffer.from(text, "base64");
  const decipher = crypto.createDecipheriv("aes-128-gcm", aesKey, Buffer.from(iv.map((byte) => ~byte & 0xff)));
  decipher.setAuthTag(data.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]).toString("utf8"));
}

// A file picked in the Flow: encrypted as the Meta describes it, and the descriptor the Flow sends.
export function encryptFlowMedia(bytes, { cdnUrl = "https://cdn.example.test/media/1", fileName = "comprovante.png" } = {}) {
  const encryptionKey = crypto.randomBytes(32);
  const hmacKey = crypto.randomBytes(32);
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-cbc", encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  const mac = crypto.createHmac("sha256", hmacKey).update(iv).update(ciphertext).digest().subarray(0, 10);
  const file = Buffer.concat([ciphertext, mac]);
  return {
    file,
    item: { media_id: "media-1", cdn_url: cdnUrl, file_name: fileName, encryption_metadata: {
      encrypted_hash: sha256(file), iv: iv.toString("base64"), encryption_key: encryptionKey.toString("base64"),
      hmac_key: hmacKey.toString("base64"), plaintext_hash: sha256(bytes) } },
  };
}

export function fakeFetch(files) {
  return async (url) => (files.has(url) ? { ok: true, arrayBuffer: async () => files.get(url) } : { ok: false, status: 404 });
}

// The database of the Flow's sessions: one row, locked, created and saved as the endpoint does. `municipalities` are the ids that exist.
export function fakeSessionDatabase(row, { municipalities = [MUNICIPALITY_ID] } = {}) {
  const state = { row: row ? { ...row } : null, statements: [] };
  const client = {
    async query(sql, params = []) {
      const statement = sql.trim();
      state.statements.push(statement.split(/\s+/)[0]);
      if (/^(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)/.test(statement)) return { rows: [] };
      if (statement.includes("FOR UPDATE")) {
        return { rows: state.row && params[0] === state.row.token_hash ? [{ ...state.row, progress: structuredClone(state.row.progress) }] : [] };
      }
      if (statement.startsWith("INSERT INTO whatsapp_flow_sessions")) {
        if (!state.row) {
          state.row = { token_hash: params[0], municipality_id: params[1], phone: params[2], progress: {}, screen: null, request_id: null,
            protocol: null, expires_at: params[4] };
        }
        return { rows: [] };
      }
      if (statement.startsWith("DELETE FROM whatsapp_flow_sessions WHERE token_hash")) {
        if (state.row?.token_hash === params[0]) state.row = null;
        return { rows: [] };
      }
      if (statement.includes("FROM municipalities WHERE id = $1")) {
        return { rows: municipalities.includes(params[0]) ? [{ id: params[0], name: "Cidade Teste", contact: "(00) 0000-0000" }] : [] };
      }
      if (statement.startsWith("UPDATE whatsapp_flow_sessions")) {
        state.row = { ...state.row, progress: JSON.parse(params[2]), screen: params[3], request_id: params[4], protocol: params[5] };
        return { rows: [] };
      }
      throw new Error(`Consulta inesperada: ${statement.slice(0, 60)}`);
    },
    release() {},
  };
  return { state, connect: async () => client };
}

export function flowCatalog(overrides = {}) {
  const castration = { id: "castration", name: "Castração", active: true, breedIds: [], documents: [{ id: "residence", name: "Comprovante de residência", required: true }] };
  const vaccine = { id: "vaccine", name: "Vacinação", active: true, charged: true, billingAmount: "R$ 10,00", breedIds: ["poodle"], documents: [] };
  const requestTypes = [castration, vaccine];
  return {
    municipalityId: MUNICIPALITY_ID,
    settings: { requestTypes, documentTypes: [{ id: "residence", name: "Comprovante de residência", required: true, active: true }], neighborhoods: [], whatsapp: {}, smsQuota: null },
    requestTypes,
    species: [{ id: "canino", name: "Cão", active: true }, { id: "felino", name: "Gato", active: true }],
    sizes: [{ id: "pequeno", name: "Pequeno", weightStart: "0", weightEnd: "5", weightUnit: "kg", active: true }],
    breeds: [{ id: "poodle", name: "Poodle", speciesId: "canino", active: true }, { id: "srd", name: "Vira-lata", speciesId: "canino", active: true }],
    neighborhoodNames: ["Centro", "Vila Nova"],
    phoneEnabled: true,
    municipality: { name: "Cidade Teste", contact: "(00) 0000-0000" },
    ...overrides,
  };
}

// One occurrence of the agenda with its places.
export const agendaDay = (date, remaining, overrides = {}) => ({
  id: `day-${date}`, occurrenceKey: `rule:r1:${date}`, date, active: true, kind: "regular", locationName: "Centro de Zoonoses",
  locationAddress: "Rua Exemplo, 1", addressUrl: "", slots: [{ time: "08:00", vacancies: 5, remaining }], ...overrides,
});

const AGENDA_KEYS = ["aviso","aviso_visivel","botao","calendario_visivel","contato_texto","datas_indisponiveis","init_mes","init_schedule","locais","locais_visivel","max_date","meses","min_date","mutiroes_texto","mutiroes_visivel","sem_vagas_texto","sem_vagas_visivel"];
// The data each screen of the Flow declares (flow/flow_final.json): an answer must carry all of it, and nothing else.
export const SCREEN_DATA_KEYS = Object.freeze({
  INICIO: ["aviso","aviso_visivel","botao","init_tutorship","intro"],
  TUTOR: ["aviso","aviso_visivel","bairro_lista_visivel","bairro_texto_visivel","bairros","botao","err_cep","err_cpf","err_email","err_phone","err_tutor","init_address","init_cep","init_city","init_cpf","init_email","init_neighborhood","init_neighborhood_texto","init_phone","init_state","init_tutor"],
  AVISOS: ["aviso","aviso_visivel","botao","err_contato_email","err_contato_phone","init_contato_email","init_contato_phone","init_notify","quer_avisos","sem_tutor"],
  ANIMAL: ["acoes","animais","aviso","aviso_visivel","bairro_lista_visivel","bairros","botao","especies","init_age","init_breedDescription","init_breedDescription_texto","init_breedType","init_coat","init_dewormed","init_food","init_illnessHistory","init_name","init_neighborhood","init_neighborhood_texto","init_requestTypeIds","init_sex","init_size","init_species","init_vaccinated","lista_texto","modo_form","portes","procedimentos","raca_lista_visivel","raca_texto_visivel","raca_visivel","racas","titulo_animal"],
  AGENDA: AGENDA_KEYS,
  FOTO: ["aviso","aviso_visivel","botao"],
  DOCUMENTO: ["aviso","aviso_visivel","botao","doc_descricao","doc_erro","doc_id","doc_titulo","pode_pular"],
  DOC_REVISAO: ["aviso","aviso_visivel","botao","documentos","enviados_texto","novo_doc_descricao","novo_doc_erro"],
  DECLARACAO: ["aviso","aviso_visivel","botao","declaracao_texto","resumo"],
  DECLARACAO_TEXTO: ["aviso","aviso_visivel","botao","texto"],
  REAGENDAR: AGENDA_KEYS,
  CONCLUIDO: ["protocolo","protocolo_texto"],
  INDISPONIVEL: ["contato_texto","mensagem"],
});

// The forward routes the Flow allows (its routing_model); reloading the same screen is always allowed.
export const FLOW_ROUTES = Object.freeze({"INICIO":["TUTOR","AVISOS","INDISPONIVEL"],"TUTOR":["AVISOS"],"AVISOS":["ANIMAL"],"ANIMAL":["AGENDA"],"AGENDA":["FOTO","INDISPONIVEL"],"FOTO":["DOCUMENTO","DECLARACAO"],"DOCUMENTO":["DOC_REVISAO"],"DOC_REVISAO":["DECLARACAO"],"DECLARACAO":["DECLARACAO_TEXTO","REAGENDAR","CONCLUIDO"],"DECLARACAO_TEXTO":["REAGENDAR","CONCLUIDO"],"REAGENDAR":["CONCLUIDO","INDISPONIVEL"],"CONCLUIDO":[],"INDISPONIVEL":[]});
