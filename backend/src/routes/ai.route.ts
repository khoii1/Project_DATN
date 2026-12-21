import { Router } from "express";
import { analyzeZone, chatZone, clearChatHistory, getChatHistory } from "../controllers/ai.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { analyzeZoneSchema, chatHistoryQuerySchema, chatZoneSchema } from "../validators/ai.schema";

export const aiRouter = Router();

aiRouter.use(authenticate);
aiRouter.post("/analyze-zone", validate(analyzeZoneSchema), analyzeZone);
aiRouter.post("/chat", validate(chatZoneSchema), chatZone);
aiRouter.get("/chat/history", validate(chatHistoryQuerySchema, "query"), getChatHistory);
aiRouter.delete("/chat/history", validate(chatHistoryQuerySchema, "query"), clearChatHistory);
