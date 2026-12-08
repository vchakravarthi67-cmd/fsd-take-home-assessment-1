const assert = require("assert");
const path = require("path");
const { loadReconciled, parseCrmDate } = require("../server/reconcile");

const ROOT = path.resolve(__dirname, "..");
const meetings = loadReconciled(ROOT);
let failures = 0;

function test(name, callback) {
  try {
    callback();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures++;
    console.error(`FAIL ${name}`);
    console.error(error.stack);
  }
}

test("malformed CRM date is normalized", () => {
  assert.equal(parseCrmDate("03-15/2025"), "2025-03-15");
});

test("reconciled record has source attribution", () => {
  const lunch = meetings.find((item) => item.title === "Lunch Meeting");
  assert.ok(lunch);
  assert.deepEqual(lunch.sources, ["crm", "calendar"]);
  assert.ok(lunch.provenance.crm);
  assert.ok(lunch.provenance.calendar);
});

test("summit location conflict is reported", () => {
  const summit = meetings.find((item) => item.title === "Portfolio Walkthrough");
  assert.ok(summit);
  assert.ok(summit.conflicts.some((item) => item.field === "location"));
});

test("Pinnacle duplicate calendar records are collapsed", () => {
  const investorUpdate = meetings.find((item) => item.title === "Investor Update");
  assert.ok(investorUpdate);
  assert.deepEqual(investorUpdate.calendar_duplicate_ids, ["CAL-A5", "CAL-A6"]);
});

test("CRM-only and calendar-only records remain available", () => {
  assert.ok(meetings.some((item) => item.sources.length === 1 && item.sources[0] === "crm"));
  assert.ok(meetings.some((item) => item.sources.length === 1 && item.sources[0] === "calendar"));
});

if (failures) process.exit(1);
