import test from "node:test";
import assert from "node:assert/strict";
import { buildTimeEntryWhere } from "../lib/services/time-filters.ts";

test("buildTimeEntryWhere adds source/goal/project filters when provided", () => {
  const where = buildTimeEntryWhere(
    "user_1",
    { start: new Date("2026-02-01"), end: new Date("2026-02-07") },
    { source: "manual", goalId: "goal_1", projectId: "proj_1" }
  );

  assert.equal(where.userId, "user_1");
  assert.equal(where.source, "manual");
  assert.equal(where.goalId, "goal_1");
  assert.equal(where.projectId, "proj_1");
});

test("buildTimeEntryWhere omits source when set to all", () => {
  const where = buildTimeEntryWhere(
    "user_1",
    { start: new Date("2026-02-01"), end: new Date("2026-02-07") },
    { source: "all" }
  );

  assert.equal(where.source, undefined);
});
