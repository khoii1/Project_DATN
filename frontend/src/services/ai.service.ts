import { api } from "./api";

export type AiHealthStatus = "GOOD" | "WARNING" | "CRITICAL";

export interface ZoneAiAnalysis {
  status: AiHealthStatus;
  headline: string;
  summary: string;
  irrigationAdvice: string;
  recommendations: string[];
  generatedAt: string;
  model: string;
  contextSummary: {
    zoneId: string;
    zoneName: string;
    farmName: string;
    cropNames: string[];
    sensorCount: number;
    openAlertCount: number;
  };
}

export interface ZoneAiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ZoneAiChatResponse {
  answer: string;
  generatedAt: string;
  model: string;
}

interface Envelope<T> {
  success: true;
  message: string;
  data: T;
}

export const aiService = {
  async analyzeZone(zoneId: string): Promise<ZoneAiAnalysis> {
    const response = await api.post<Envelope<ZoneAiAnalysis>>("/ai/analyze-zone", { zoneId });
    return response.data.data;
  },

  async chatZone(zoneId: string, question: string, history: ZoneAiChatMessage[]): Promise<ZoneAiChatResponse> {
    const response = await api.post<Envelope<ZoneAiChatResponse>>("/ai/chat", {
      zoneId,
      question,
      history: history.slice(-6),
    });
    return response.data.data;
  },

  async getChatHistory(zoneId: string): Promise<ZoneAiChatMessage[]> {
    const response = await api.get<Envelope<{ items: Array<{ role: "user" | "assistant"; content: string }> }>>(
      "/ai/chat/history",
      { params: { zoneId } }
    );
    return response.data.data.items.map((item) => ({ role: item.role, content: item.content }));
  },

  async clearChatHistory(zoneId: string): Promise<void> {
    await api.delete("/ai/chat/history", { params: { zoneId } });
  },
};
