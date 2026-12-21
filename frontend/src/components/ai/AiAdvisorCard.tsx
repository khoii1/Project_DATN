import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, CheckCircle2, Droplets, Loader2, Send, Sparkles, Trash2 } from "lucide-react";
import { aiService, type AiHealthStatus, type ZoneAiAnalysis, type ZoneAiChatMessage } from "../../services/ai.service";
import { getApiErrorMessage } from "../../services/api";
import { StatusBadge } from "../ui/StatusBadge";

interface AiAdvisorCardProps {
  zoneId: string;
  zoneName?: string;
}

const QUICK_QUESTIONS = [
  "Hôm nay có cần tưới thêm không?",
  "Môi trường hiện tại có hợp với cây trồng không?",
  "Có chỉ số nào bất thường cần lưu ý không?",
];

const statusMeta: Record<AiHealthStatus, { label: string; tone: "success" | "warning" | "danger" }> = {
  GOOD: { label: "Môi trường tốt", tone: "success" },
  WARNING: { label: "Cần chú ý", tone: "warning" },
  CRITICAL: { label: "Nguy cơ cao", tone: "danger" },
};

export function AiAdvisorCard({ zoneId, zoneName }: AiAdvisorCardProps) {
  const [analysis, setAnalysis] = useState<ZoneAiAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState("");

  const [messages, setMessages] = useState<ZoneAiChatMessage[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [question, setQuestion] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setAnalysis(null);
    setAnalysisError("");
    setMessages([]);
    setChatError("");
    setQuestion("");
    if (!zoneId) return;
    setHistoryLoading(true);
    aiService
      .getChatHistory(zoneId)
      .then((items) => {
        if (active) setMessages(items);
      })
      .catch(() => {
        // Ignore history fetch errors so user can still start a fresh chat
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [zoneId]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, chatLoading]);

  const handleClearHistory = async () => {
    if (!zoneId || clearingHistory || messages.length === 0) return;
    setClearingHistory(true);
    setChatError("");
    try {
      await aiService.clearChatHistory(zoneId);
      setMessages([]);
    } catch (error) {
      setChatError(getApiErrorMessage(error, "Không thể xóa lịch sử trò chuyện lúc này."));
    } finally {
      setClearingHistory(false);
    }
  };

  // Gửi yêu cầu phân tích khu vực lên Backend (POST /api/ai/analyze-zone)
  const handleAnalyze = async () => {
    if (!zoneId || analyzing) return;
    setAnalyzing(true);
    setAnalysisError("");
    try {
      const result = await aiService.analyzeZone(zoneId);
      setAnalysis(result);
    } catch (error) {
      setAnalysisError(getApiErrorMessage(error, "Không thể phân tích bằng AI lúc này."));
    } finally {
      setAnalyzing(false);
    }
  };

  // Gửi câu hỏi + lịch sử hội thoại cho AI (POST /api/ai/chat) và hiển thị phản hồi
  const askQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!zoneId || !trimmed || chatLoading) return;
    const nextHistory: ZoneAiChatMessage[] = [...messages, { role: "user", content: trimmed }];
    setMessages(nextHistory);
    setQuestion("");
    setChatLoading(true);
    setChatError("");
    try {
      const response = await aiService.chatZone(zoneId, trimmed, messages);
      setMessages([...nextHistory, { role: "assistant", content: response.answer }]);
    } catch (error) {
      setChatError(getApiErrorMessage(error, "Trợ lý AI tạm thời chưa phản hồi được."));
    } finally {
      setChatLoading(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void askQuestion(question);
  };

  return (
    <section className="surface-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-brand-600">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-600">Trợ lý AI canh tác</p>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900">
              Phân tích cảm biến và tư vấn thông minh{zoneName ? ` · ${zoneName}` : ""}
            </h2>
          </div>
        </div>
        <button
          type="button"
          disabled={!zoneId || analyzing}
          onClick={() => void handleAnalyze()}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {analyzing ? "Đang phân tích..." : analysis ? "Phân tích lại" : "Phân tích bằng AI"}
        </button>
      </div>

      {!zoneId ? (
        <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
          Hãy chọn một trang trại và khu vực để trợ lý AI phân tích dữ liệu cảm biến thực tế.
        </p>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            {analysisError && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                {analysisError}
              </p>
            )}

            {analysis ? (
              <div className="space-y-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{analysis.headline}</h3>
                  <StatusBadge label={statusMeta[analysis.status].label} tone={statusMeta[analysis.status].tone} />
                </div>
                <p className="text-sm leading-6 text-slate-700">{analysis.summary}</p>
                <div className="rounded-xl border border-blue-100 bg-blue-50/80 p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-blue-800">
                    <Droplets className="h-4 w-4" />
                    Đề xuất tưới tiêu
                  </p>
                  <p className="mt-1 text-xs leading-5 text-blue-900">{analysis.irrigationAdvice}</p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Khuyến nghị chăm sóc</p>
                  <ul className="mt-2 space-y-1.5">
                    {analysis.recommendations.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs leading-5 text-slate-700">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <p className="text-[11px] text-slate-400">
                  Phân tích dựa trên {analysis.contextSummary.sensorCount} cảm biến thực tế · Cập nhật lúc{" "}
                  {new Intl.DateTimeFormat("vi-VN", { timeStyle: "short", dateStyle: "short" }).format(
                    new Date(analysis.generatedAt)
                  )}
                </p>
              </div>
            ) : (
              <div className="flex h-full min-h-[168px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
                <Bot className="h-8 w-8 text-slate-400" />
                <p className="mt-2 text-sm font-semibold text-slate-700">Chưa có bản phân tích nào cho khu vực này</p>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  Nhấn <strong>Phân tích bằng AI</strong> để hệ thống tổng hợp dữ liệu 4 cảm biến từ ESP32, loại cây trồng
                  và cảnh báo hiện tại nhằm đưa ra đề xuất tưới phù hợp.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Hỏi nhanh trợ lý AI</p>
                {messages.length > 0 && (
                  <button
                    type="button"
                    disabled={clearingHistory || chatLoading}
                    onClick={() => void handleClearHistory()}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {clearingHistory ? "Đang xóa..." : "Xóa lịch sử"}
                  </button>
                )}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={chatLoading}
                    onClick={() => void askQuestion(q)}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-left text-[11px] font-medium text-slate-700 transition hover:border-brand-300 hover:bg-emerald-50 hover:text-brand-700 disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {historyLoading && messages.length === 0 && (
                <div className="mt-3 inline-flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Đang tải lịch sử hội thoại...
                </div>
              )}

              {messages.length > 0 && (
                <div ref={chatScrollRef} className="mt-3 max-h-56 space-y-2.5 overflow-y-auto pr-1">
                  {messages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl px-3 py-2 text-xs leading-5 ${
                        msg.role === "user"
                          ? "ml-6 bg-brand-600 text-white"
                          : "mr-4 border border-slate-200 bg-slate-50 text-slate-800"
                      }`}
                    >
                      {msg.content}
                    </div>
                  ))}
                  {chatLoading && (
                    <div className="mr-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Đang tổng hợp dữ liệu...
                    </div>
                  )}
                </div>
              )}

              {chatError && (
                <p className="mt-2.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{chatError}</p>
              )}
            </div>

            <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
              <input
                type="text"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Nhập câu hỏi về khu vực này..."
                maxLength={600}
                disabled={chatLoading}
                className="h-10 flex-1 rounded-xl border border-slate-200 px-3 text-xs text-slate-800 outline-none transition focus:border-brand-500"
              />
              <button
                type="submit"
                disabled={chatLoading || !question.trim()}
                aria-label="Gửi câu hỏi"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-600 text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
