import { db } from "@/lib/db";
import { deriveAutoEntryContext } from "@/lib/services/time-entry-context";

// States that count as "working" - when an issue is in one of these states, time is being tracked
const WORKING_STATES = ["In Progress", "In Review"];

function isWorkingState(state: string): boolean {
  return WORKING_STATES.some((s) => state.toLowerCase().includes(s.toLowerCase()));
}

/**
 * Compute time entries from state transitions for a specific issue.
 * Deletes existing auto-generated entries and recomputes from transitions.
 */
export async function computeTimeEntries(issueId: string) {
  // Get all transitions ordered by time
  const transitions = await db.stateTransition.findMany({
    where: { issueId },
    orderBy: { timestamp: "asc" },
  });

  // Get issue to find goal mapping
  const issue = await db.linearIssue.findUnique({
    where: { id: issueId },
    include: {
      project: {
        include: {
          goalMappings: {
            select: { goalId: true },
          },
        },
      },
      linearAccount: {
        select: { userId: true },
      },
    },
  });

  if (!issue) return;

  const { userId, projectId, goalId } = deriveAutoEntryContext(issue);

  // Delete existing auto-generated time entries for this issue
  await db.timeEntry.deleteMany({
    where: { issueId, source: "auto" },
  });

  // Process transitions into time entries
  let activeEntry: { startTime: Date; state: string } | null = null;

  for (const transition of transitions) {
    if (isWorkingState(transition.toState) && !activeEntry) {
      // Starting work
      activeEntry = {
        startTime: transition.timestamp,
        state: transition.toState,
      };
    } else if (!isWorkingState(transition.toState) && activeEntry) {
      // Stopping work
      const duration = Math.floor(
        (transition.timestamp.getTime() - activeEntry.startTime.getTime()) / 1000
      );

      // Only create entry if duration is positive and reasonable (< 24 hours)
      if (duration > 0 && duration < 86400) {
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
      }

      activeEntry = null;
    }
  }

  // If there's an active entry with no end, leave it open (currently in progress)
  if (activeEntry) {
    await db.timeEntry.create({
      data: {
        userId,
        projectId,
        issueId,
        goalId,
        startTime: activeEntry.startTime,
        state: activeEntry.state,
        source: "auto",
      },
    });
  }
}

/**
 * Recompute all time entries for a user (sync recovery)
 */
export async function recomputeAllTimeEntries(userId: string) {
  const linearAccount = await db.linearAccount.findUnique({
    where: { userId },
    include: { issues: { select: { id: true } } },
  });

  if (!linearAccount) return;

  for (const issue of linearAccount.issues) {
    await computeTimeEntries(issue.id);
  }
}

// ============================================================
// Aggregation queries for analytics
// ============================================================

interface DateRange {
  start: Date;
  end: Date;
}

/**
 * Get total time grouped by project
 */
export async function getTimeByProject(userId: string, range: DateRange) {
  const entries = await db.timeEntry.findMany({
    where: {
      issue: { linearAccount: { userId } },
      startTime: { gte: range.start },
      endTime: { lte: range.end },
      duration: { not: null },
    },
    include: {
      issue: {
        include: { project: true },
      },
    },
  });

  const byProject = new Map<string, { name: string; duration: number; projectId: string }>();

  for (const entry of entries) {
    const projectName = entry.issue.project?.name || "No Project";
    const projectId = entry.issue.project?.id || "none";
    const existing = byProject.get(projectId) || { name: projectName, duration: 0, projectId };
    existing.duration += entry.duration || 0;
    byProject.set(projectId, existing);
  }

  return Array.from(byProject.values()).sort((a, b) => b.duration - a.duration);
}

/**
 * Get total time grouped by goal
 */
export async function getTimeByGoal(userId: string, range: DateRange) {
  const entries = await db.timeEntry.findMany({
    where: {
      issue: { linearAccount: { userId } },
      startTime: { gte: range.start },
      endTime: { lte: range.end },
      duration: { not: null },
    },
    include: { goal: true },
  });

  const byGoal = new Map<string, { name: string; category: string | null; duration: number; goalId: string }>();

  for (const entry of entries) {
    const goalName = entry.goal?.title || "Unaligned";
    const goalId = entry.goal?.id || "none";
    const category = entry.goal?.category || null;
    const existing = byGoal.get(goalId) || { name: goalName, category, duration: 0, goalId };
    existing.duration += entry.duration || 0;
    byGoal.set(goalId, existing);
  }

  return Array.from(byGoal.values()).sort((a, b) => b.duration - a.duration);
}

/**
 * Get daily time totals
 */
export async function getTimeByDay(userId: string, range: DateRange) {
  const entries = await db.timeEntry.findMany({
    where: {
      issue: { linearAccount: { userId } },
      startTime: { gte: range.start },
      endTime: { lte: range.end },
      duration: { not: null },
    },
    select: {
      startTime: true,
      duration: true,
    },
  });

  const byDay = new Map<string, number>();

  for (const entry of entries) {
    const dayKey = entry.startTime.toISOString().split("T")[0];
    byDay.set(dayKey, (byDay.get(dayKey) || 0) + (entry.duration || 0));
  }

  return Array.from(byDay.entries())
    .map(([date, duration]) => ({ date, duration }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Get weekly time trends
 */
export async function getTimeTrend(userId: string, weeks: number) {
  const now = new Date();
  const results = [];

  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = new Date(now);
    weekStart.setDate(weekStart.getDate() - weekStart.getDay() + 1 - i * 7); // Monday
    weekStart.setHours(0, 0, 0, 0);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);
    weekEnd.setHours(23, 59, 59, 999);

    const entries = await db.timeEntry.findMany({
      where: {
        issue: { linearAccount: { userId } },
        startTime: { gte: weekStart },
        endTime: { lte: weekEnd },
        duration: { not: null },
      },
      select: { duration: true },
    });

    const totalDuration = entries.reduce((sum, e) => sum + (e.duration || 0), 0);

    results.push({
      weekStart: weekStart.toISOString().split("T")[0],
      weekEnd: weekEnd.toISOString().split("T")[0],
      duration: totalDuration,
      label: `${weekStart.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`,
    });
  }

  return results;
}

/**
 * Get attention distribution by goal category (for radar chart)
 */
export async function getAttentionDistribution(userId: string, range: DateRange) {
  const entries = await db.timeEntry.findMany({
    where: {
      issue: { linearAccount: { userId } },
      startTime: { gte: range.start },
      endTime: { lte: range.end },
      duration: { not: null },
    },
    include: { goal: true },
  });

  const categories = new Map<string, number>();

  for (const entry of entries) {
    const category = entry.goal?.category || "uncategorized";
    categories.set(category, (categories.get(category) || 0) + (entry.duration || 0));
  }

  const total = Array.from(categories.values()).reduce((sum, d) => sum + d, 0);

  return Array.from(categories.entries()).map(([category, duration]) => ({
    category,
    duration,
    percentage: total > 0 ? (duration / total) * 100 : 0,
  }));
}

/**
 * Get Sankey data: Goal -> Project -> Issue time flow
 */
export async function getSankeyData(userId: string, range: DateRange) {
  const entries = await db.timeEntry.findMany({
    where: {
      issue: { linearAccount: { userId } },
      startTime: { gte: range.start },
      endTime: { lte: range.end },
      duration: { not: null },
    },
    include: {
      goal: true,
      issue: {
        include: { project: true },
      },
    },
  });

  const links: Array<{ source: string; target: string; value: number }> = [];
  const linkMap = new Map<string, number>();

  for (const entry of entries) {
    const goalName = entry.goal?.title || "Unaligned";
    const projectName = entry.issue.project?.name || "No Project";
    const issueName = entry.issue.title;
    const duration = entry.duration || 0;

    // Goal -> Project link
    const gpKey = `${goalName}|||${projectName}`;
    linkMap.set(gpKey, (linkMap.get(gpKey) || 0) + duration);

    // Project -> Issue link (only top issues to avoid clutter)
    const piKey = `${projectName}|||${issueName}`;
    linkMap.set(piKey, (linkMap.get(piKey) || 0) + duration);
  }

  for (const [key, value] of linkMap.entries()) {
    const [source, target] = key.split("|||");
    links.push({ source, target, value });
  }

  // Limit issue-level links to top 10 by value
  const goalProjectLinks = links.filter((l) => !links.some((l2) => l2.source === l.target && l2.source !== l.source));
  const projectIssueLinks = links
    .filter((l) => links.some((l2) => l2.target === l.source))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  return [...goalProjectLinks, ...projectIssueLinks].filter((l) => l.value > 0);
}

/**
 * Get total tracked time for a date range
 */
export async function getTotalTime(userId: string, range: DateRange): Promise<number> {
  const entries = await db.timeEntry.findMany({
    where: {
      issue: { linearAccount: { userId } },
      startTime: { gte: range.start },
      endTime: { lte: range.end },
      duration: { not: null },
    },
    select: { duration: true },
  });

  return entries.reduce((sum, e) => sum + (e.duration || 0), 0);
}

/**
 * Get count of completed issues in a date range
 */
export async function getCompletedIssuesCount(userId: string, range: DateRange): Promise<number> {
  return db.linearIssue.count({
    where: {
      linearAccount: { userId },
      completedAt: { gte: range.start, lte: range.end },
    },
  });
}
