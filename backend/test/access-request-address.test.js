import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import accessRequestRoutes from "../src/routes/accessRequests.js";
import { pool } from "../src/db/index.js";
import { nextDocumentNumber } from "../src/repositories/document-numbers.js";
import { DocumentSequence, documentNumberYear, formatDocumentNumber } from "../../shared/document-number-contract.js";

const MUNICIPALITY = "11111111-1111-4111-8111-111111111111";
const clientFetch = globalThis.fetch;
const base = {
  requester_type: "PROTETOR", responsible_name: "Maria Silva", email: "maria@example.test", phone: "(48) 99999-1234", municipality_id: MUNICIPALITY,
};

async function fixture(t, { failInsert = false, duplicate = false } = {}) {
  const previous = { query: pool.query, connect: pool.connect };
  const inserts = [];
  const transactions = [];
  const sequences = new Map();
  let before;
  pool.query = async (sql, values = []) => {
    if (sql === "BEGIN") { before = new Map(sequences); transactions.push(sql); return { rows: [] }; }
    if (sql === "COMMIT") { transactions.push(sql); return { rows: [] }; }
    if (sql === "ROLLBACK") {
      sequences.clear();
      for (const [key, value] of before) sequences.set(key, value);
      transactions.push(sql);
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO document_counters")) {
      assert.equal(values[1], DocumentSequence.PROTOCOL);
      const key = values.join(":");
      const seq = (sequences.get(key) || 0) + 1;
      sequences.set(key, seq);
      return { rows: [{ seq }] };
    }
    if (sql.includes("FROM municipalities WHERE id=$1 AND active=TRUE")) {
      return { rows: values[0] === MUNICIPALITY ? [{ id: MUNICIPALITY, name: "Test City" }] : [] };
    }
    if (sql.includes("pg_advisory_xact_lock") || sql.includes("SELECT value FROM config") || sql.includes("INSERT INTO config")) return { rows: [] };
    if (!sql.includes("INSERT INTO access_requests")) throw new Error("Unexpected access-request test query");
    if (failInsert) throw new Error("Insert failed");
    if (duplicate) throw Object.assign(new Error("Duplicate internal detail"), { code: "23505", constraint: "access_requests_pending_email_key" });
    const columns = sql.slice(sql.indexOf("(") + 1, sql.indexOf(")")).split(",").map((column) => column.trim());
    const row = Object.fromEntries(columns.map((column, index) => [column, values[index]]));
    inserts.push(row);
    return { rows: [{ id: "33333333-3333-4333-8333-333333333333", status: "PENDENTE", ...row }] };
  };
  pool.connect = async () => ({ query: pool.query, release() {} });
  const app = express();
  app.use(express.json());
  app.use("/access", accessRequestRoutes);
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    pool.query = previous.query; pool.connect = previous.connect;
  });
  const send = async (body) => {
    const response = await clientFetch(`http://127.0.0.1:${server.address().port}/access`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  return { send, inserts, transactions, consumeProtocol: () => nextDocumentNumber(pool, { municipalityId: MUNICIPALITY, sequence: DocumentSequence.PROTOCOL }) };
}

test("a credentialing request keeps the whole address, trimmed, with the CEP as 00000-000 and the UF in capitals", async (t) => {
  const { send, inserts } = await fixture(t);
  const sent = await send({ ...base, cep: "88801600", address: " Rua Ararangua ", address_number: " 88 ", neighborhood: " Centro ", city: " Criciuma ", state: "sc" });
  assert.equal(sent.status, 201);
  assert.deepEqual(
    [inserts[0].cep, inserts[0].address, inserts[0].address_number, inserts[0].neighborhood, inserts[0].city, inserts[0].state],
    ["88801-600", "Rua Ararangua", "88", "Centro", "Criciuma", "SC"],
  );
  assert.equal(inserts[0].municipality_id, MUNICIPALITY);
});

test("the address is optional, as the tutor's", async (t) => {
  const { send, inserts } = await fixture(t);
  assert.equal((await send(base)).status, 201);
  assert.deepEqual([inserts[0].cep, inserts[0].address, inserts[0].address_number, inserts[0].neighborhood, inserts[0].city, inserts[0].state], ["", "", "", "", "", ""]);
});

test("a malformed or too long address is refused with the words the screen uses, and nothing is stored", async (t) => {
  const { send, inserts } = await fixture(t);
  const cases = [
    [{ cep: "8880" }, "Informe um CEP com 8 dígitos."],
    [{ state: "S" }, "Informe a UF com 2 letras."],
    [{ state: "S1" }, "Informe a UF com 2 letras."],
    [{ address: "x".repeat(201) }, "Endereço muito longo."],
    [{ address_number: "9".repeat(21) }, "Número muito longo."],
    [{ neighborhood: "x".repeat(121) }, "Bairro muito longo."],
    [{ city: "x".repeat(121) }, "Cidade muito longa."],
  ];
  for (const [address, message] of cases) {
    const refused = await send({ ...base, ...address });
    assert.deepEqual([refused.status, refused.body.error], [400, message], JSON.stringify(address));
  }
  assert.equal(inserts.length, 0);
});

test("an ONG saves the organization CNPJ and the responsible CPF separately and confirms without returning them", async (t) => {
  const { send, inserts } = await fixture(t);
  const result = await send({
    ...base, requester_type: "ONG", organization_name: "Instituto Patas",
    responsible_cpf: "529.982.247-25", organization_cnpj: "12.abc.345/01de-35",
  });
  assert.equal(result.status, 201);
  assert.deepEqual(Object.keys(result.body).sort(), ["id", "protocol", "status"]);
  assert.deepEqual(
    [inserts[0].organization_name, inserts[0].responsible_cpf, inserts[0].organization_cnpj, inserts[0].assigned_sector],
    ["Instituto Patas", "52998224725", "12ABC34501DE35", "ONGs"],
  );
  assert.equal(Object.hasOwn(inserts[0], "document"), false);
});

test("accreditations use the same municipal counter as other protocols", async (t) => {
  const { send, consumeProtocol, transactions } = await fixture(t);
  const year = documentNumberYear();
  assert.equal(await consumeProtocol(), formatDocumentNumber(1, year));
  assert.equal((await send(base)).body.protocol, formatDocumentNumber(2, year));
  assert.equal(await consumeProtocol(), formatDocumentNumber(3, year));
  assert.deepEqual(transactions, ["BEGIN", "COMMIT"]);
  assert.equal((await send({ ...base, requester_type: "ONGS" })).status, 400);
  assert.equal((await send({ ...base, responsibleName: "Noncanonical input" })).status, 400);
});

test("a failed accreditation insert rolls back the number allocation", async (t) => {
  const { send, consumeProtocol, transactions } = await fixture(t, { failInsert: true });
  assert.equal((await send(base)).status, 500);
  assert.deepEqual(transactions, ["BEGIN", "ROLLBACK"]);
  assert.equal(await consumeProtocol(), formatDocumentNumber(1, documentNumberYear()));
});

test("a pending identity conflict rolls back the protocol and hides the original accreditation", async (t) => {
  const { send, consumeProtocol, transactions } = await fixture(t, { duplicate: true });
  const response = await send(base);
  assert.equal(response.status, 409);
  assert.deepEqual(response.body, { error: "Já existe um credenciamento em análise para este e-mail ou documento." });
  assert.deepEqual(transactions, ["BEGIN", "ROLLBACK"]);
  assert.equal(await consumeProtocol(), formatDocumentNumber(1, documentNumberYear()));
});

test("a protector stores only the responsible CPF, with no organization data", async (t) => {
  const { send, inserts } = await fixture(t);
  assert.equal((await send({
    ...base, organization_name: "Unused", organization_cnpj: "04.252.011/0001-10", responsible_cpf: "529.982.247-25",
  })).status, 201);
  assert.deepEqual(
    [inserts[0].organization_name, inserts[0].organization_cnpj, inserts[0].responsible_cpf, inserts[0].assigned_sector],
    [null, null, "52998224725", "Protetores"],
  );
});

test("an explicit type, valid optional documents and an active municipality are checked before inserting", async (t) => {
  const { send, inserts } = await fixture(t);
  const cases = [
    [{ requester_type: "" }, "Escolha o tipo de solicitante."],
    [{ responsible_cpf: "CPF 529.982.247-25" }, "Informe um CPF válido."],
    [{ requester_type: "ONG", organization_cnpj: "12.ABC.345/01DE-36" }, "Informe um CNPJ válido."],
    [{ municipality_id: "22222222-2222-4222-8222-222222222222" }, "Selecione um município ativo."],
  ];
  for (const [input, message] of cases) {
    const refused = await send({ ...base, ...input });
    assert.deepEqual([refused.status, refused.body.error], [400, message]);
  }
  assert.equal(inserts.length, 0);
});
