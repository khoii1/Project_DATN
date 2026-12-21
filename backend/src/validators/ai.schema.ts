import { z } from "zod";

export const analyzeZoneSchema = z.object({
  zoneId: z.string().trim().min(1, "Vui lòng chọn khu vực cần phân tích"),
});

export const chatZoneSchema = z.object({
  zoneId: z.string().trim().min(1, "Vui lòng chọn khu vực"),
  question: z.string().trim().min(2, "Vui lòng nhập câu hỏi").max(600, "Câu hỏi tối đa 600 ký tự"),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1500),
      })
    )
    .max(8)
    .optional(),
});

export const chatHistoryQuerySchema = z.object({
  zoneId: z.string().trim().min(1, "Vui lòng chọn khu vực"),
});

export type AnalyzeZoneInput = z.infer<typeof analyzeZoneSchema>;
export type ChatZoneInput = z.infer<typeof chatZoneSchema>;
export type ChatHistoryQuery = z.infer<typeof chatHistoryQuerySchema>;
