import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const schema = fs.readFileSync("prisma/schema.prisma", "utf8");

test("schema includes manual time + reminders + views models", () => {
  assert.ok(schema.includes("model GoalReminderEvent"));
  assert.ok(schema.includes("model SavedView"));
  assert.ok(schema.includes("source    String    @default(\"auto\")"));
});
