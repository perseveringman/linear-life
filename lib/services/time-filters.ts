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
