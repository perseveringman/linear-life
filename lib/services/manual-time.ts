import { db } from "@/lib/db";

export async function createManualTimeEntry(
  userId: string,
  data: {
    title: string;
    startTime: Date;
    endTime: Date;
    goalId?: string;
    projectId?: string;
    notes?: string;
  }
) {
  const duration = Math.floor(
    (data.endTime.getTime() - data.startTime.getTime()) / 1000
  );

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

export async function updateManualTimeEntry(
  userId: string,
  id: string,
  data: {
    title?: string;
    startTime?: Date;
    endTime?: Date;
    goalId?: string | null;
    projectId?: string | null;
    notes?: string | null;
  }
) {
  const duration =
    data.startTime && data.endTime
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
