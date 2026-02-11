import test from "node:test";
import assert from "node:assert/strict";
import { deriveAutoEntryContext } from "../lib/services/time-entry-context.ts";

test("deriveAutoEntryContext returns userId/projectId/goalId", () => {
  const ctx = deriveAutoEntryContext({
    linearAccount: { userId: "user_1" },
    projectId: "project_1",
    project: {
      goalMappings: [{ goalId: "goal_1" }],
    },
  });

  assert.deepEqual(ctx, {
    userId: "user_1",
    projectId: "project_1",
    goalId: "goal_1",
  });
});
