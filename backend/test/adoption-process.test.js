import test from "node:test";
import assert from "node:assert/strict";
import { AdoptionInterestStatus, AdoptionProcessAction, AdoptionStatus } from "../../shared/adoption-contract.js";
import { adoptionAgeFields, adoptionProcessChange } from "../src/services/adoption-process.js";
import { adoptionVisibleInGallery, publicAdoption } from "../src/services/adoption-public-view.js";

const actor = { id: "actor", name: "Equipe" };
const selected = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const now = new Date("2026-12-07T15:00:00.000Z");
const available = { status: AdoptionStatus.AVAILABLE, interests: [{ id: selected, name: "Maria" }, { id: other, name: "João" }] };

const change = (adoption, action, input = {}) => adoptionProcessChange(adoption, { action, actor, now, ...input });

test("start keeps only the selected interest and cancel does not restore removed interests", () => {
  assert.throws(() => change(available, AdoptionProcessAction.START), { status: 400 });
  const started = change(available, AdoptionProcessAction.START, { interestId: selected });
  assert.equal(started.status, AdoptionStatus.IN_PROGRESS);
  assert.equal(started.selected_interest_id, selected);
  assert.deepEqual(JSON.parse(started.interests), [available.interests[0]]);
  const pending = { ...available, ...started, interests: JSON.parse(started.interests), process_history: JSON.parse(started.process_history) };
  assert.throws(() => change(pending, AdoptionProcessAction.START, { interestId: other }), { status: 409 });
  assert.throws(() => change(pending, AdoptionProcessAction.CANCEL, { reason: "  " }), { status: 400 });
  const canceled = change(pending, AdoptionProcessAction.CANCEL, { reason: "  A pessoa desistiu.  " });
  assert.equal(canceled.status, AdoptionStatus.AVAILABLE);
  assert.equal(canceled.selected_interest_id, null);
  assert.equal(Object.hasOwn(canceled, "interests"), false);
  assert.deepEqual(JSON.parse(canceled.process_history), [
    { action: "start", at: now.toISOString(), userId: actor.id, userName: actor.name, interestId: selected },
    { action: "cancel", at: now.toISOString(), userId: actor.id, userName: actor.name, interestId: selected, reason: "A pessoa desistiu." },
  ]);
});

test("completion requires an active choice and marks the other interests for future notices", () => {
  assert.throws(() => change(available, AdoptionProcessAction.COMPLETE), { status: 409 });
  const progress = { ...available, status: AdoptionStatus.IN_PROGRESS, selected_interest_id: selected };
  const completed = change(progress, AdoptionProcessAction.COMPLETE);
  assert.equal(completed.status, AdoptionStatus.ADOPTED);
  assert.equal(completed.selected_interest_id, selected);
  assert.deepEqual(JSON.parse(completed.interests).map(({ status }) => status), [AdoptionInterestStatus.SELECTED, AdoptionInterestStatus.NOT_SELECTED]);
  assert.equal(JSON.parse(completed.process_history)[0].action, "complete");
  assert.equal(adoptionVisibleInGallery(progress, { showInProgress: true }), true);
  assert.equal(adoptionVisibleInGallery(progress, { showInProgress: false }), false);
  assert.equal(adoptionVisibleInGallery(completed, { showInProgress: true }), false);
  assert.equal(publicAdoption(progress).selected_interest_id, undefined);
  assert.equal(publicAdoption(completed).process_history, undefined);
});

test("ages retain legacy text or store an explicit age in months", () => {
  assert.deepEqual(adoptionAgeFields({ age: " 8 meses " }), { age: "8 meses", age_months: 8 });
  assert.deepEqual(adoptionAgeFields({ age: "cerca de 2 anos" }), { age: "cerca de 2 anos", age_months: null });
  assert.deepEqual(adoptionAgeFields({ age_months: 24 }), { age: "2 anos", age_months: 24 });
  assert.deepEqual(adoptionAgeFields({ age_months: null }), { age: "", age_months: null });
  assert.throws(() => adoptionAgeFields({ age_months: 1.5 }), { status: 400 });
});
