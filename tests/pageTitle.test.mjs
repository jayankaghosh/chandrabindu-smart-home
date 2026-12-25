import assert from "node:assert/strict";
import test from "node:test";
import { pageTitle } from "../components/pageTitle.ts";

test("the tab says the house and what is showing, and only the house at home", () => {
  assert.equal(pageTitle("Memento"), "Chandrabindu | Memento");
  assert.equal(pageTitle(""), "Chandrabindu");
});
