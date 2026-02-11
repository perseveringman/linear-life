import test from "node:test";
import assert from "node:assert/strict";
import { manualTimeSchema } from "../lib/validation/manual-time.ts";

test("manualTimeSchema rejects endTime before startTime", () => {
  const result = manualTimeSchema.safeParse({
    title: "Deep work",
    startTime: "2026-02-10T10:00",
    endTime: "2026-02-10T09:00",
  });

  assert.equal(result.success, false);
});
