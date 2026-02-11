import { z } from "zod";

export const manualTimeSchema = z
  .object({
    title: z.string().min(1).max(200),
    startTime: z.string(),
    endTime: z.string(),
    goalId: z.string().optional(),
    projectId: z.string().optional(),
    notes: z.string().max(2000).optional(),
  })
  .refine((data) => new Date(data.endTime) > new Date(data.startTime), {
    message: "endTime must be after startTime",
    path: ["endTime"],
  });
