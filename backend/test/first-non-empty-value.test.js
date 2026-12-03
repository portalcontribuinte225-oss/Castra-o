import test from "node:test";
import assert from "node:assert/strict";
import { firstNonEmptyValue } from "../src/first-non-empty-value.js";

test("chooses the first supplied value while preserving zero and false", () => {
  assert.equal(firstNonEmptyValue(undefined, null, "", "current", "later"), "current");
  assert.equal(firstNonEmptyValue(undefined, 0, "existing"), 0);
  assert.equal(firstNonEmptyValue("", false, true), false);
  assert.equal(firstNonEmptyValue(undefined, null, ""), undefined);
});
