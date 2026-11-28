import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import municipalitiesRouter from "../src/routes/municipalities.js";
import { pool } from "../src/db/index.js";
import { AdoptionStatus } from "../../shared/adoption-contract.js";
import { RequestKind, RequestStatus } from "../../shared/request-contract.js";
import { ProcedureStatus } from "../../shared/request-procedure-contract.js";

const CITY_A = "11111111-1111-4111-8111-111111111111";
const CITY_B = "22222222-2222-4222-8222-222222222222";
const EMPTY_CITY = "33333333-3333-4333-8333-333333333333";
const INACTIVE_CITY = "44444444-4444-4444-8444-444444444444";
const VALID_CITIES = [CITY_A, CITY_B, EMPTY_CITY];

const firstCityRequests = [
  {
    request_type: RequestKind.PROCEDURE,
    status: RequestStatus.SCHEDULED,
    animals: [
      {
        requestTypeIds: ["vaccine", "chip", "exam"],
        procedures: [
          { requestTypeId: "vaccine", status: ProcedureStatus.DONE },
          { requestTypeId: "chip", status: ProcedureStatus.DONE },
          { requestTypeId: "exam", status: ProcedureStatus.SCHEDULED },
        ],
      },
      {
        requestTypeIds: ["surgery"],
        procedures: [{ requestTypeId: "surgery", status: ProcedureStatus.REJECTED }],
      },
    ],
    cpf: "private fixture",
  },
  {
    request_type: RequestKind.PROCEDURE,
    status: RequestStatus.COMPLETED,
    animals: [{ requestTypeIds: ["vaccine"] }, { requestTypeIds: ["vaccine"] }],
  },
  {
    request_type: RequestKind.TRANSFER,
    status: RequestStatus.COMPLETED,
    animals: [{ requestTypeIds: ["transfer"] }],
  },
];

async function fixture(t) {
  const previousQuery = pool.query;
  const aggregateCalls = [];
  pool.query = async (sql, values) => {
    const [municipalityId] = values;
    if (sql.includes("FROM municipalities")) {
      assert.match(sql, /active=TRUE/);
      return { rows: VALID_CITIES.includes(municipalityId) ? [{ id: municipalityId }] : [] };
    }
    aggregateCalls.push({ sql, values });
    assert.match(sql, /municipality_id = \$1/);
    assert.ok(VALID_CITIES.includes(municipalityId));
    if (sql.includes("FROM adoptions")) {
      assert.equal(values[1], AdoptionStatus.ADOPTED);
      return { rows: [{ total: municipalityId === CITY_A ? "2" : municipalityId === CITY_B ? "8" : "0" }] };
    }
    assert.match(sql, /FROM requests/);
    assert.match(sql, /status = \$2 OR animals @> \$3::jsonb/);
    assert.equal(values[1], RequestStatus.COMPLETED);
    assert.deepEqual(JSON.parse(values[2]), [{ procedures: [{ status: ProcedureStatus.DONE }] }]);
    return { rows: municipalityId === CITY_A ? firstCityRequests : [] };
  };
  const app = express();
  app.use("/municipalities", municipalitiesRouter);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    pool.query = previousQuery;
  });

  async function read(municipalityId) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/municipalities/${municipalityId}/public-metrics`);
    return { status: response.status, body: await response.json() };
  }
  return { read, aggregateCalls };
}

test("the public home counts actual procedures per animal and sends only totals for the selected city", async (t) => {
  const { read } = await fixture(t);
  assert.deepEqual(await read(CITY_A), { status: 200, body: { adoptedCount: 2, completedProcedureCount: 4 } });
  assert.deepEqual(await read(CITY_B), { status: 200, body: { adoptedCount: 8, completedProcedureCount: 0 } });
  assert.deepEqual(await read(EMPTY_CITY), { status: 200, body: { adoptedCount: 0, completedProcedureCount: 0 } });
});

test("invalid or inactive municipalities cannot load aggregate rows", async (t) => {
  const { read, aggregateCalls } = await fixture(t);
  assert.equal((await read("invalid")).status, 400);
  assert.equal((await read(INACTIVE_CITY)).status, 400);
  assert.equal(aggregateCalls.length, 0);
});
