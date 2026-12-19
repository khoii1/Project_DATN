import type { NextFunction, Request, Response } from "express";
import { aiService } from "../services/ai.service";
import type { AnalyzeZoneInput, ChatZoneInput } from "../validators/ai.schema";

// Tiếp nhận yêu cầu phân tích khu vực và chuyển vào aiService
export async function analyzeZone(req: Request, res: Response, next: NextFunction) {
  try {
    const { zoneId } = req.body as AnalyzeZoneInput;
    const data = await aiService.analyzeZone(zoneId, req.user!);
    res.json({ success: true, message: "Phân tích khu vực bằng AI thành công", data });
  } catch (error) {
    next(error);
  }
}

// Tiếp nhận câu hỏi + lịch sử chat và chuyển vào aiService
export async function chatZone(req: Request, res: Response, next: NextFunction) {
  try {
    const { zoneId, question, history } = req.body as ChatZoneInput;
    const data = await aiService.chatZone(zoneId, question, history, req.user!);
    res.json({ success: true, message: "Trợ lý AI đã phản hồi", data });
  } catch (error) {
    next(error);
  }
}
