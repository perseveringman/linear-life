# Manual Time Entries, Goal Reminders, and Saved Views Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add manual time entry management, goal due-date reminders, and saved views/filters for time analytics.

**Architecture:** Extend Prisma schema (TimeEntry/User/Goal + new SavedView and GoalReminderEvent), add service-layer helpers for filtering/reminder scheduling, expose new API routes for manual entries, reminders, and views, and update time analytics UI to support filters and saved views with minimal new UI components.

**Tech Stack:** Next.js App Router, Prisma, PostgreSQL, shadcn/ui, Zod, React (client components)

---

### Task 1: Add a small test harness + time-entry filter helper

**Files:**
- Create: `vitest.config.ts`
- Modify: `package.json`
- Create: `lib/services/time-filters.ts`
- Create: `tests/time-filters.test.ts`

**Step 1: Write the failing test**

```ts
// tests/time-filters.test.ts
import { describe, expect, it } from "vitest";
import { buildTimeEntryWhere } from "@/lib/services/time-filters";

describe("buildTimeEntryWhere", () => {
  it("adds source/goal/project filters when provided", () => {
    const where = buildTimeEntryWhere(
      "user_1",
      { start: new Date("2026-02-01"), end: new Date("2026-02-07") },
      { source: "manual", goalId: "goal_1", projectId: "proj_1" }
    );

    expect(where.userId).toBe("user_1");
    expect(where.source).toBe("manual");
    expect(where.goalId).toBe("goal_1");
    expect(where.projectId).toBe("proj_1");
  });

  it("omits source when set to all", () => {
    const where = buildTimeEntryWhere(
      "user_1",
      { start: new Date("2026-02-01"), end: new Date("2026-02-07") },
      { source: "all" }
    );

    expect(where.source).toBeUndefined();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with "Missing script: test" or "vitest: command not found"

**Step 3: Write minimal implementation + test config**

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./"),
    },
  },
});
```

```json
// package.json (scripts)
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint",
    "test": "vitest run"
  },
  "devDependencies": {
    "vitest": "^2.1.9"
  }
}
```

```ts
// lib/services/time-filters.ts
export type TimeEntrySourceFilter = "auto" | "manual" | "all";

interface DateRange {
  start: Date;
  end: Date;
}

interface TimeEntryFilters {
  source?: TimeEntrySourceFilter;
  goalId?: string;
  projectId?: string;
}

export function buildTimeEntryWhere(
  userId: string,
  range: DateRange,
  filters?: TimeEntryFilters
) {
  const where: Record<string, unknown> = {
    userId,
    startTime: { gte: range.start },
    endTime: { lte: range.end },
    duration: { not: null },
  };

  if (filters?.source && filters.source !== "all") {
    where.source = filters.source;
  }
  if (filters?.goalId) {
    where.goalId = filters.goalId;
  }
  if (filters?.projectId) {
    where.projectId = filters.projectId;
  }

  return where;
}
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS

**Step 5: Commit**

```bash
git add vitest.config.ts package.json lib/services/time-filters.ts tests/time-filters.test.ts
git commit -m "test: add vitest and time filter helper"
```

---

### Task 2: Extend Prisma schema for manual entries, reminders, saved views

**Files:**
- Modify: `prisma/schema.prisma`

**Step 1: Write the failing test**

Add a placeholder schema check test so the change is intentional.

```ts
// tests/schema-intent.test.ts
import { describe, expect, it } from "vitest";
import fs from "fs";

it("schema includes manual time + reminders + views models", () => {
  const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
  expect(schema).toContain("model GoalReminderEvent");
  expect(schema).toContain("model SavedView");
  expect(schema).toContain("source    String    @default(\"auto\")");
});
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with missing models

**Step 3: Write minimal schema changes**

```prisma
// prisma/schema.prisma (additions/edits)
model User {
  // ...existing fields
  timeEntries TimeEntry[]
  reminderEvents GoalReminderEvent[]
  savedViews SavedView[]
}

model LinearProject {
  // ...existing fields
  timeEntries TimeEntry[]
}

model Goal {
  // ...existing fields
  dueDate        DateTime?
  reminderPolicy Json?
  reminderEvents GoalReminderEvent[]
}

model TimeEntry {
  id        String   @id @default(cuid())
  userId    String
  issueId   String?
  projectId String?
  goalId    String?
  title     String?
  notes     String?
  startTime DateTime
  endTime   DateTime?
  duration  Int?
  state     String?
  source    String   @default("auto")
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  user    User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  issue   LinearIssue?  @relation(fields: [issueId], references: [id], onDelete: Cascade)
  project LinearProject? @relation(fields: [projectId], references: [id])
  goal    Goal?         @relation(fields: [goalId], references: [id])

  @@index([userId, startTime])
  @@index([projectId, startTime])
  @@index([goalId, startTime])
}

model GoalReminderEvent {
  id           String   @id @default(cuid())
  goalId       String
  userId       String
  scheduledFor DateTime
  status       String   @default("pending") // pending | sent | dismissed | snoozed
  snoozeUntil  DateTime?
  sentAt       DateTime?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  goal Goal @relation(fields: [goalId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, status])
  @@unique([goalId, scheduledFor])
}

model SavedView {
  id        String   @id @default(cuid())
  userId    String
  name      String
  viewType  String   // "time"
  filters   Json
  isDefault Boolean  @default(false)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, viewType])
  @@unique([userId, viewType, name])
}
```

**Step 4: Run test + Prisma validate**

Run: `npm test`
Expected: PASS

Run: `npx prisma validate`
Expected: PASS

**Step 5: Commit**

```bash
git add prisma/schema.prisma tests/schema-intent.test.ts
git commit -m "db: extend schema for manual time, reminders, saved views"
```

---

### Task 3: Update time entry computation to include user/project and tolerate manual rows

**Files:**
- Modify: `lib/services/time-tracking.ts`

**Step 1: Write the failing test**

```ts
// tests/time-tracking-where.test.ts
import { describe, expect, it } from "vitest";
import { buildTimeEntryWhere } from "@/lib/services/time-filters";

it("does not require issue linkage for manual entries", () => {
  const where = buildTimeEntryWhere(
    "user_1",
    { start: new Date("2026-02-01"), end: new Date("2026-02-07") },
    { source: "manual" }
  );

  expect(where).toHaveProperty("userId", "user_1");
});
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: PASS (sanity) — if it fails, fix before continuing.

**Step 3: Update computeTimeEntries to set userId + projectId**

```ts
// lib/services/time-tracking.ts (inside computeTimeEntries)
const issue = await db.linearIssue.findUnique({
  where: { id: issueId },
  include: {
    project: {
      include: {
        goalMappings: {
          include: { goal: true },
        },
      },
    },
    linearAccount: true,
  },
});

const userId = issue.linearAccount.userId;
const projectId = issue.projectId || null;

// when creating time entries
await db.timeEntry.create({
  data: {
    userId,
    projectId,
    issueId,
    goalId,
    startTime: activeEntry.startTime,
    endTime: transition.timestamp,
    duration,
    state: activeEntry.state,
    source: "auto",
  },
});
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS

**Step 5: Commit**

```bash
git add lib/services/time-tracking.ts tests/time-tracking-where.test.ts
git commit -m "feat: include user/project ids on auto time entries"
```

---

### Task 4: Manual time entry validation + service layer

**Files:**
- Create: `lib/validation/manual-time.ts`
- Create: `lib/services/manual-time.ts`
- Create: `tests/manual-time.validation.test.ts`

**Step 1: Write the failing test**

```ts
// tests/manual-time.validation.test.ts
import { describe, expect, it } from "vitest";
import { manualTimeSchema } from "@/lib/validation/manual-time";

it("rejects endTime before startTime", () => {
  const result = manualTimeSchema.safeParse({
    title: "Deep work",
    startTime: "2026-02-10T10:00",
    endTime: "2026-02-10T09:00",
  });
  expect(result.success).toBe(false);
});
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with module not found

**Step 3: Write minimal implementation**

```ts
// lib/validation/manual-time.ts
import { z } from "zod";

export const manualTimeSchema = z.object({
  title: z.string().min(1).max(200),
  startTime: z.string(),
  endTime: z.string(),
  goalId: z.string().optional(),
  projectId: z.string().optional(),
  notes: z.string().max(2000).optional(),
}).refine((data) => new Date(data.endTime) > new Date(data.startTime), {
  message: "endTime must be after startTime",
  path: ["endTime"],
});
```

```ts
// lib/services/manual-time.ts
import { db } from "@/lib/db";

export async function createManualTimeEntry(userId: string, data: {
  title: string;
  startTime: Date;
  endTime: Date;
  goalId?: string;
  projectId?: string;
  notes?: string;
}) {
  const duration = Math.floor((data.endTime.getTime() - data.startTime.getTime()) / 1000);

  return db.timeEntry.create({
    data: {
      userId,
      title: data.title,
      startTime: data.startTime,
      endTime: data.endTime,
      duration,
      goalId: data.goalId || null,
      projectId: data.projectId || null,
      notes: data.notes || null,
      source: "manual",
      state: "manual",
    },
  });
}

export async function updateManualTimeEntry(userId: string, id: string, data: {
  title?: string;
  startTime?: Date;
  endTime?: Date;
  goalId?: string | null;
  projectId?: string | null;
  notes?: string | null;
}) {
  const duration = data.startTime && data.endTime
    ? Math.floor((data.endTime.getTime() - data.startTime.getTime()) / 1000)
    : undefined;

  return db.timeEntry.update({
    where: { id, userId },
    data: {
      ...data,
      duration,
    },
  });
}

export async function deleteManualTimeEntry(userId: string, id: string) {
  return db.timeEntry.delete({ where: { id, userId } });
}
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS

**Step 5: Commit**

```bash
git add lib/validation/manual-time.ts lib/services/manual-time.ts tests/manual-time.validation.test.ts
git commit -m "feat: add manual time validation + service"
```

---

### Task 5: Manual time entry API + time analytics filters

**Files:**
- Create: `app/api/time/entries/route.ts`
- Create: `app/api/time/entries/[id]/route.ts`
- Modify: `app/api/time/route.ts`
- Modify: `lib/services/time-tracking.ts`
- Modify: `app/api/export/route.ts`

**Step 1: Write the failing test**

```ts
// tests/manual-time.api.test.ts
import { describe, expect, it } from "vitest";
import { manualTimeSchema } from "@/lib/validation/manual-time";

it("accepts a valid manual time payload", () => {
  const result = manualTimeSchema.safeParse({
    title: "Write plan",
    startTime: "2026-02-10T10:00",
    endTime: "2026-02-10T12:00",
  });
  expect(result.success).toBe(true);
});
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: PASS (sanity) — fix if failing.

**Step 3: Implement API + filter usage**

```ts
// app/api/time/entries/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { manualTimeSchema } from "@/lib/validation/manual-time";
import { createManualTimeEntry } from "@/lib/services/manual-time";
import { db } from "@/lib/db";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const entries = await db.timeEntry.findMany({
    where: { userId: session.user.id },
    include: { goal: true, project: true, issue: true },
    orderBy: { startTime: "desc" },
    take: 50,
  });

  return NextResponse.json(entries);
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = manualTimeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", details: parsed.error.flatten() }, { status: 400 });
  }

  const entry = await createManualTimeEntry(session.user.id, {
    title: parsed.data.title,
    startTime: new Date(parsed.data.startTime),
    endTime: new Date(parsed.data.endTime),
    goalId: parsed.data.goalId,
    projectId: parsed.data.projectId,
    notes: parsed.data.notes,
  });

  return NextResponse.json(entry, { status: 201 });
}
```

```ts
// app/api/time/entries/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { updateManualTimeEntry, deleteManualTimeEntry } from "@/lib/services/manual-time";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await request.json();

  const entry = await updateManualTimeEntry(session.user.id, id, {
    title: body.title,
    startTime: body.startTime ? new Date(body.startTime) : undefined,
    endTime: body.endTime ? new Date(body.endTime) : undefined,
    goalId: body.goalId ?? undefined,
    projectId: body.projectId ?? undefined,
    notes: body.notes ?? undefined,
  });

  return NextResponse.json(entry);
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  await deleteManualTimeEntry(session.user.id, id);
  return NextResponse.json({ success: true });
}
```

```ts
// lib/services/time-tracking.ts (example usage for filters)
import { buildTimeEntryWhere, TimeEntrySourceFilter } from "@/lib/services/time-filters";

interface TimeFilters {
  source?: TimeEntrySourceFilter;
  goalId?: string;
  projectId?: string;
}

export async function getTimeByProject(userId: string, range: DateRange, filters?: TimeFilters) {
  const entries = await db.timeEntry.findMany({
    where: {
      OR: [{ userId }, { issue: { linearAccount: { userId } } }],
      ...buildTimeEntryWhere(userId, range, filters),
    },
    include: {
      project: true,
      issue: { include: { project: true } },
    },
  });
  // ...map using entry.project ?? entry.issue?.project
}
```

```ts
// app/api/time/route.ts (extract filters)
const source = searchParams.get("source") as "auto" | "manual" | "all" | null;
const goalId = searchParams.get("goalId") || undefined;
const projectId = searchParams.get("projectId") || undefined;
const filters = { source: source || "all", goalId, projectId };
```

```ts
// app/api/export/route.ts (handle manual entries)
const entries = await db.timeEntry.findMany({
  where: {
    OR: [{ userId: session.user.id }, { issue: { linearAccount: { userId: session.user.id } } }],
    duration: { not: null },
  },
  include: { issue: { include: { project: true } }, project: true, goal: true },
});

const rows = entries.map((entry) => [
  entry.startTime.toISOString().split("T")[0],
  entry.startTime.toISOString(),
  entry.endTime?.toISOString() || "",
  entry.duration ? (entry.duration / 3600).toFixed(2) : "",
  `"${(entry.issue?.title || entry.title || "Manual Entry").replace(/"/g, '""')}"`,
  `"${(entry.project?.name || entry.issue?.project?.name || "No Project").replace(/"/g, '""')}"`,
  `"${entry.goal?.title || "Unaligned"}"`,
  entry.goal?.category || "",
]);
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS

**Step 5: Commit**

```bash
git add app/api/time/entries app/api/time/route.ts lib/services/time-tracking.ts app/api/export/route.ts tests/manual-time.api.test.ts
git commit -m "feat: manual time API + analytics filters"
```

---

### Task 6: Manual time entry UI + Time Analytics filters

**Files:**
- Create: `components/time/time-entry-form.tsx`
- Create: `components/time/time-entries-table.tsx`
- Create: `components/time/time-filters.tsx`
- Modify: `components/time-charts-client.tsx`
- Modify: `app/(dashboard)/time/page.tsx`

**Step 1: Write the failing test**

```ts
// tests/time-filters.ui.test.ts
import { describe, expect, it } from "vitest";
import { normalizeDateInput } from "@/components/time/time-filters";

describe("normalizeDateInput", () => {
  it("keeps yyyy-mm-dd values unchanged", () => {
    expect(normalizeDateInput("2026-02-10")).toBe("2026-02-10");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with module not found

**Step 3: Implement UI components**

```tsx
// components/time/time-filters.tsx
export function normalizeDateInput(value: string) {
  return value.trim().slice(0, 10);
}
```

```tsx
// components/time/time-entry-form.tsx (outline)
"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function TimeEntryForm({ goals, projects, onSaved }: { goals: any[]; projects: any[]; onSaved: () => void }) {
  // state + submit to /api/time/entries
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>New Time Entry</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Time Entry</DialogTitle>
        </DialogHeader>
        {/* form fields: title, startTime, endTime, goal, project, notes */}
      </DialogContent>
    </Dialog>
  );
}
```

```tsx
// components/time/time-entries-table.tsx (outline)
"use client";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";

export function TimeEntriesTable({ entries, onEdit, onDelete }: any) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Title</TableHead>
          <TableHead>Start</TableHead>
          <TableHead>End</TableHead>
          <TableHead>Duration</TableHead>
          <TableHead>Source</TableHead>
          <TableHead></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map((entry: any) => (
          <TableRow key={entry.id}>
            <TableCell>{entry.issue?.title || entry.title}</TableCell>
            <TableCell>{new Date(entry.startTime).toLocaleString()}</TableCell>
            <TableCell>{entry.endTime ? new Date(entry.endTime).toLocaleString() : "In progress"}</TableCell>
            <TableCell>{entry.duration ? Math.round(entry.duration / 60) + "m" : ""}</TableCell>
            <TableCell>{entry.source}</TableCell>
            <TableCell>
              <Button variant="ghost" size="sm" onClick={() => onEdit(entry)}>Edit</Button>
              <Button variant="ghost" size="sm" onClick={() => onDelete(entry.id)}>Delete</Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
```

```tsx
// components/time-charts-client.tsx (outline changes)
"use client";

// add local state for filters + fetch to /api/time + /api/time/entries
// use <TimeEntryForm /> + <TimeEntriesTable /> under charts
```

```tsx
// app/(dashboard)/time/page.tsx (add goals/projects for selects)
const goals = await getGoals(session.user.id);
const projects = await db.linearProject.findMany({ where: { linearAccount: { userId: session.user.id } } });

<TimeChartsClient
  initialData={{ byProject, byGoal, byDay, trend, attention, sankey, totalTime }}
  goals={goals}
  projects={projects}
/>
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS

**Step 5: Commit**

```bash
git add components/time app/(dashboard)/time/page.tsx components/time-charts-client.tsx tests/time-filters.ui.test.ts
git commit -m "feat: manual time UI + time filters"
```

---

### Task 7: Goal due date + reminder policy in API/UI

**Files:**
- Modify: `lib/services/goals.ts`
- Modify: `app/api/goals/route.ts`
- Modify: `components/goals/goal-form.tsx`
- Modify: `components/goals/goal-card.tsx`
- Modify: `app/(dashboard)/goals/[id]/page.tsx`

**Step 1: Write the failing test**

```ts
// tests/goal-due-status.test.ts
import { describe, expect, it } from "vitest";
import { getGoalDueStatus } from "@/lib/utils/goals";

it("marks overdue when dueDate is in the past", () => {
  expect(getGoalDueStatus(new Date("2026-01-01"))).toBe("overdue");
});
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with module not found

**Step 3: Implement due date utilities + UI fields**

```ts
// lib/utils/goals.ts
export type GoalDueStatus = "ok" | "due_soon" | "overdue";

export function getGoalDueStatus(dueDate?: Date | null): GoalDueStatus {
  if (!dueDate) return "ok";
  const now = new Date();
  const diffDays = Math.ceil((dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return "overdue";
  if (diffDays <= 7) return "due_soon";
  return "ok";
}
```

```ts
// app/api/goals/route.ts (zod schema additions)
const createGoalSchema = z.object({
  // ...existing
  dueDate: z.string().datetime().optional(),
  reminderPolicy: z.record(z.any()).optional(),
});

const updateGoalSchema = z.object({
  // ...existing
  dueDate: z.string().datetime().optional(),
  reminderPolicy: z.record(z.any()).optional(),
});
```

```tsx
// components/goals/goal-form.tsx (add due date + reminder)
<div className="grid grid-cols-2 gap-4">
  <div className="space-y-2">
    <Label htmlFor="dueDate">Due Date</Label>
    <Input id="dueDate" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
  </div>
  <div className="space-y-2">
    <Label>Reminder</Label>
    <Select value={reminder} onValueChange={setReminder}>
      <SelectTrigger><SelectValue placeholder="No reminder" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="none">None</SelectItem>
        <SelectItem value="7-3-1">7/3/1 days before</SelectItem>
        <SelectItem value="3-1">3/1 days before</SelectItem>
      </SelectContent>
    </Select>
  </div>
</div>
```

```tsx
// components/goals/goal-card.tsx (badge)
const dueStatus = getGoalDueStatus(goal.dueDate ? new Date(goal.dueDate) : null);
{dueStatus === "overdue" && <Badge variant="destructive">Overdue</Badge>}
{dueStatus === "due_soon" && <Badge variant="secondary">Due Soon</Badge>}
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS

**Step 5: Commit**

```bash
git add lib/utils/goals.ts app/api/goals/route.ts components/goals/goal-form.tsx components/goals/goal-card.tsx app/(dashboard)/goals/[id]/page.tsx tests/goal-due-status.test.ts
git commit -m "feat: goal due date + reminder policy"
```

---

### Task 8: Reminder generation + in-app notifications

**Files:**
- Create: `lib/services/reminders.ts`
- Create: `app/api/cron/goal-reminders/route.ts`
- Create: `app/api/reminders/route.ts`
- Create: `app/api/reminders/[id]/route.ts`
- Create: `components/reminders/reminders-popover.tsx`
- Modify: `components/layout/header.tsx`

**Step 1: Write the failing test**

```ts
// tests/reminders.test.ts
import { describe, expect, it } from "vitest";
import { buildReminderDates } from "@/lib/services/reminders";

it("builds reminder dates for 7/3/1 policy", () => {
  const due = new Date("2026-02-20");
  const dates = buildReminderDates(due, { daysBefore: [7, 3, 1] });
  expect(dates.length).toBe(3);
});
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with module not found

**Step 3: Implement reminder service + routes**

```ts
// lib/services/reminders.ts
export function buildReminderDates(dueDate: Date, policy: { daysBefore: number[] }) {
  return policy.daysBefore
    .map((d) => new Date(dueDate.getTime() - d * 24 * 60 * 60 * 1000))
    .filter((d) => d.getTime() > Date.now() - 24 * 60 * 60 * 1000);
}
```

```ts
// app/api/cron/goal-reminders/route.ts
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buildReminderDates } from "@/lib/services/reminders";

export async function POST() {
  const goals = await db.goal.findMany({
    where: { status: "active", dueDate: { not: null } },
    select: { id: true, userId: true, dueDate: true, reminderPolicy: true },
  });

  for (const goal of goals) {
    if (!goal.dueDate) continue;
    const policy = (goal.reminderPolicy as any) || { daysBefore: [7, 3, 1] };
    const dates = buildReminderDates(goal.dueDate, policy);
    for (const date of dates) {
      await db.goalReminderEvent.upsert({
        where: { goalId_scheduledFor: { goalId: goal.id, scheduledFor: date } },
        update: {},
        create: {
          goalId: goal.id,
          userId: goal.userId,
          scheduledFor: date,
        },
      });
    }
  }

  return NextResponse.json({ ok: true });
}
```

```tsx
// components/reminders/reminders-popover.tsx (outline)
"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Bell } from "lucide-react";

export function RemindersPopover() {
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    fetch("/api/reminders").then((r) => r.json()).then(setItems);
  }, []);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon">
          <Bell className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80">
        {items.length === 0 ? "No reminders" : items.map((r) => <div key={r.id}>{r.goal.title}</div>)}
      </PopoverContent>
    </Popover>
  );
}
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS

**Step 5: Commit**

```bash
git add lib/services/reminders.ts app/api/cron/goal-reminders app/api/reminders components/reminders/reminders-popover.tsx components/layout/header.tsx tests/reminders.test.ts
git commit -m "feat: goal reminders service + notifications"
```

---

### Task 9: Saved views API + UI integration

**Files:**
- Create: `lib/services/views.ts`
- Create: `app/api/views/route.ts`
- Create: `app/api/views/[id]/route.ts`
- Create: `components/time/saved-view-menu.tsx`
- Modify: `components/time-charts-client.tsx`

**Step 1: Write the failing test**

```ts
// tests/views.test.ts
import { describe, expect, it } from "vitest";
import { normalizeViewFilters } from "@/lib/services/views";

it("strips empty filters", () => {
  expect(normalizeViewFilters({ goalId: "", projectId: "" })).toEqual({});
});
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with module not found

**Step 3: Implement saved views**

```ts
// lib/services/views.ts
export function normalizeViewFilters(filters: Record<string, any>) {
  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(filters)) {
    if (value !== "" && value !== undefined && value !== null) cleaned[key] = value;
  }
  return cleaned;
}
```

```ts
// app/api/views/route.ts (outline)
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { normalizeViewFilters } from "@/lib/services/views";

export async function GET() { /* list user views */ }
export async function POST(request: NextRequest) { /* create view */ }
```

```tsx
// components/time/saved-view-menu.tsx (outline)
"use client";

export function SavedViewMenu({ views, onSelect, onSave }: any) {
  // render select + save dialog
}
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS

**Step 5: Commit**

```bash
git add lib/services/views.ts app/api/views components/time/saved-view-menu.tsx components/time-charts-client.tsx tests/views.test.ts
git commit -m "feat: saved views API + UI"
```

---

### Task 10: Final pass on analytics + exports + reports

**Files:**
- Modify: `lib/ai/report-generator.ts`
- Modify: `app/(dashboard)/dashboard/page.tsx`
- Modify: `components/goals/goal-progress.tsx`

**Step 1: Write the failing test**

```ts
// tests/goal-progress.test.ts
import { describe, expect, it } from "vitest";
import { buildEntryTitle } from "@/lib/utils/time-entries";

it("falls back to manual title", () => {
  expect(buildEntryTitle({ title: "Manual" })).toBe("Manual");
});
```

**Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL with module not found

**Step 3: Implement helper + update UI**

```ts
// lib/utils/time-entries.ts
export function buildEntryTitle(entry: { title?: string | null; issue?: { title: string } | null }) {
  return entry.issue?.title || entry.title || "Manual Entry";
}
```

```tsx
// components/goals/goal-progress.tsx (use helper)
import { buildEntryTitle } from "@/lib/utils/time-entries";

<span className="truncate flex-1">{buildEntryTitle(entry)}</span>
```

```tsx
// app/(dashboard)/dashboard/page.tsx (do not gate on Linear)
const [totalTime, completedIssues, byGoal, trend, attention, byProject, goals] = await Promise.all([
  getTotalTime(userId, range),
  getCompletedIssuesCount(userId, range),
  getTimeByGoal(userId, range),
  getTimeTrend(userId, 8),
  getAttentionDistribution(userId, range),
  getTimeByProject(userId, range),
  getGoals(userId),
]);
```

**Step 4: Run test to verify it passes**

Run: `npm test`
Expected: PASS

**Step 5: Commit**

```bash
git add lib/utils/time-entries.ts components/goals/goal-progress.tsx app/(dashboard)/dashboard/page.tsx tests/goal-progress.test.ts
git commit -m "feat: analytics + goal progress manual entry support"
```

---

**Notes for execution**
- Run `npx prisma migrate dev -n manual-time-reminders-views` after Task 2 to apply schema changes.
- Ensure `.env.local` has `DATABASE_URL` before migrations.
- If you don’t want Vitest, remove Task 1 and replace test steps with manual verification steps.

