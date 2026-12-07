import { Router } from "express";
import { analyzeZone, chatZone } from "../controllers/ai.controller";
import { authenticate } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import { analyzeZoneSchema, chatZoneSchema } from "../validators/ai.schema";

export const aiRouter = Router();

aiRouter.use(authenticate);
aiRouter.post("/analyze-zone", validate(analyzeZoneSchema), analyzeZone);
aiRouter.post("/chat", validate(chatZoneSchema), chatZone);
