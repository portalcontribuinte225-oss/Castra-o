import crypto from "node:crypto";
import { readFileSync } from "node:fs";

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

const flowDefinition = JSON.parse(readFileSync(new URL("../../../flow/flow_final.json", import.meta.url), "utf8"));
export const FLOW_SCREEN_DATA = Object.fromEntries(flowDefinition.screens.map(({ id, data }) => [id, data]));
export const FLOW_ROUTES = flowDefinition.routing_model;
