import { prisma } from "../config/database";
import { env } from "../config/env";
import { SENSOR_TYPE_METADATA } from "../constants/sensor-metadata";
import { AppError } from "../utils/app-error";
import { farmAccessService, type ResourceActor } from "./farm-access.service";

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

interface SensorSnapshot {
  name: string;
  type: string;
  unit: string;
  latestValue: number | null;
  latestAt: string | null;
  min24h: number | null;
  avg24h: number | null;
  max24h: number | null;
  count24h: number;
}

interface AccountTotals {
  farmCount: number;
  farmNames: string[];
  zoneCount: number;
  cropCount: number;
  deviceCount: number;
  onlineDeviceCount: number;
  pumpCount: number;
  pumpNames: string[];
  sensorCount: number;
  openAlertCount: number;
}

interface FarmZoneSummary {
  zoneId: string;
  zoneName: string;
  cropCount: number;
  cropNames: string[];
  deviceCount: number;
  onlineDeviceCount: number;
}

interface FarmBreakdown {
  farmId: string;
  farmName: string;
  zones: FarmZoneSummary[];
}

interface ZoneContextBundle {
  zoneId: string;
  zoneName: string;
  zoneAreaHectares: number | null;
  farmName: string;
  farmAddress: string | null;
  farmZoneCount: number;
  cropNames: string[];
  crops: Array<{ name: string; variety: string | null; status: string }>;
  devices: Array<{ name: string; deviceCode: string; connectionStatus: string }>;
  sensorCount: number;
  openAlertCount: number;
  sensors: SensorSnapshot[];
  pumpName: string | null;
  pumpState: string;
  automationRule: { name: string; enabled: boolean; startThreshold: number; stopThreshold: number } | null;
  accountTotals: AccountTotals;
  farmBreakdown: FarmBreakdown[];
  promptText: string;
}

const SENSOR_LABELS: Record<string, string> = {
  TEMP: "Nhiệt độ không khí",
  HUMIDITY: "Độ ẩm không khí",
  LIGHT: "Cường độ ánh sáng",
  SOIL_MOISTURE: "Độ ẩm đất",
};

const CROP_STATUS_LABELS: Record<string, string> = {
  PLANNED: "Dự kiến trồng",
  GROWING: "Đang sinh trưởng",
  HARVESTED: "Đã thu hoạch",
  FAILED: "Gặp sự cố",
};

function round1(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.round(value * 10) / 10;
}

// Bước 1: truy vấn SQL Server (cảm biến 24h, cây trồng, bơm, cảnh báo) để ghép ngữ cảnh cho AI
async function buildZoneContext(zoneId: string, actor: ResourceActor): Promise<ZoneContextBundle> {
  await farmAccessService.assertZoneReadable(zoneId, actor);

  const zone = await prisma.zone.findUnique({
    where: { id: zoneId },
    include: {
      farm: { select: { name: true, address: true, _count: { select: { zones: true } } } },
      crops: {
        orderBy: { createdAt: "desc" },
        select: { name: true, variety: true, status: true },
      },
      devices: {
        include: {
          sensors: {
            where: { status: "ACTIVE" },
            orderBy: { type: "asc" },
          },
          actuators: {
            orderBy: { name: "asc" },
            include: {
              automationRules: {
                select: { name: true, enabled: true, startThreshold: true, stopThreshold: true },
              },
            },
          },
        },
      },
    },
  });

  if (!zone) {
    throw new AppError(404, "Không tìm thấy khu vực");
  }

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const allSensors = zone.devices.flatMap((d) => d.sensors);
  const allSensorIds = allSensors.map((s) => s.id);

  const sensorSnapshots: SensorSnapshot[] = await Promise.all(
    allSensors.map(async (sensor) => {
      const [latest, stats] = await Promise.all([
        prisma.sensorReading.findFirst({
          where: { sensorId: sensor.id },
          orderBy: { recordedAt: "desc" },
          select: { value: true, recordedAt: true },
        }),
        prisma.sensorReading.aggregate({
          where: { sensorId: sensor.id, recordedAt: { gte: since24h } },
          _min: { value: true },
          _avg: { value: true },
          _max: { value: true },
          _count: { _all: true },
        }),
      ]);
      const meta = SENSOR_TYPE_METADATA[sensor.type as keyof typeof SENSOR_TYPE_METADATA];
      return {
        name: sensor.name || SENSOR_LABELS[sensor.type] || sensor.type,
        type: sensor.type,
        unit: meta?.unit ?? "",
        latestValue: round1(latest?.value ?? null),
        latestAt: latest?.recordedAt ? latest.recordedAt.toISOString() : null,
        min24h: round1(stats._min.value),
        avg24h: round1(stats._avg.value),
        max24h: round1(stats._max.value),
        count24h: stats._count._all,
      };
    })
  );

  const openAlerts =
    allSensorIds.length > 0
      ? await prisma.alert.findMany({
          where: { sensorId: { in: allSensorIds }, status: { in: ["OPEN", "ACKNOWLEDGED"] } },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: { title: true, severitySnapshot: true, triggerValue: true, unitSnapshot: true, status: true },
        })
      : [];

  const cropLines =
    zone.crops.length > 0
      ? zone.crops.map(
          (c) => `- ${c.name}${c.variety ? ` (${c.variety})` : ""}: ${CROP_STATUS_LABELS[c.status] ?? c.status}`
        )
      : ["- Chưa khai báo loại cây trồng cụ thể"];

  const deviceLines =
    zone.devices.length > 0
      ? zone.devices.map((d) => `- ${d.name} (${d.deviceCode}): ${d.connectionStatus}`)
      : ["- Chưa gắn thiết bị IoT"];

  const sensorLines =
    sensorSnapshots.length > 0
      ? sensorSnapshots.map((s) => {
          const current = s.latestValue !== null ? `${s.latestValue} ${s.unit}` : "Chưa có dữ liệu";
          const stats24 =
            s.count24h > 0
              ? `24h qua: thấp nhất ${s.min24h}, trung bình ${s.avg24h}, cao nhất ${s.max24h} ${s.unit} (${s.count24h} mẫu)`
              : "chưa có mẫu đo trong 24h qua";
          return `- ${s.name}: hiện tại ${current} (${stats24})`;
        })
      : ["- Chưa có cảm biến hoạt động"];

  const pumpLines = zone.devices.flatMap((d) =>
    d.actuators.map((a) => {
      const ruleText =
        a.automationRules.length > 0
          ? a.automationRules
              .map(
                (r) =>
                  `Luật "${r.name}" (${r.enabled ? "Đang bật" : "Đang tắt"}: bật khi < ${r.startThreshold}%, tắt khi >= ${r.stopThreshold}%)`
              )
              .join("; ")
          : "Chưa cài luật tự động";
      return `- ${a.name} (${a.actuatorCode}): trạng thái hiện tại ${a.currentState}. ${ruleText}`;
    })
  );

  const alertLines =
    openAlerts.length > 0
      ? openAlerts.map((a) => `- [${a.severitySnapshot}] ${a.title} (giá trị ${a.triggerValue} ${a.unitSnapshot}, trạng thái ${a.status})`)
      : ["- Không có cảnh báo nào đang mở"];

  const farmScopeWhere =
    actor.role === "ADMIN"
      ? {}
      : actor.role === "FARM_OWNER"
        ? { ownerId: actor.id }
        : { staffAssignments: { some: { staffId: actor.id } } };

  const accessibleFarms = await prisma.farm.findMany({
    where: farmScopeWhere,
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      zones: {
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          crops: { select: { name: true, status: true } },
          devices: {
            select: {
              connectionStatus: true,
              _count: { select: { sensors: true } },
              actuators: { where: { type: "PUMP" }, select: { name: true } },
            },
          },
        },
      },
    },
  });

  const accessibleZoneIds = accessibleFarms.flatMap((f) => f.zones.map((z) => z.id));
  const totalOpenAlerts =
    accessibleZoneIds.length > 0
      ? await prisma.alert.count({
          where: {
            status: { in: ["OPEN", "ACKNOWLEDGED"] },
            sensor: { device: { zoneId: { in: accessibleZoneIds } } },
          },
        })
      : 0;

  const farmBreakdown: FarmBreakdown[] = accessibleFarms.map((f) => ({
    farmId: f.id,
    farmName: f.name,
    zones: f.zones.map((z) => ({
      zoneId: z.id,
      zoneName: z.name,
      cropCount: z.crops.length,
      cropNames: z.crops.map((c) => c.name),
      deviceCount: z.devices.length,
      onlineDeviceCount: z.devices.filter((d) => d.connectionStatus === "ONLINE").length,
    })),
  }));

  const farmBreakdownLines =
    farmBreakdown.length > 0
      ? farmBreakdown.map((f) => {
          if (f.zones.length === 0) return `- Trang trại "${f.farmName}": 0 khu vực`;
          const zoneText = f.zones
            .map(
              (z) =>
                `${z.zoneName}: ${z.cropCount} cây trồng${
                  z.cropNames.length > 0 ? ` (${z.cropNames.join(", ")})` : ""
                }, ${z.deviceCount} thiết bị`
            )
            .join("; ");
          return `- Trang trại "${f.farmName}" (${f.zones.length} khu vực): ${zoneText}`;
        })
      : ["- Chưa có trang trại nào"];

  const allAccessibleDevices = accessibleFarms.flatMap((f) => f.zones.flatMap((z) => z.devices));
  const allAccessiblePumps = allAccessibleDevices.flatMap((d) => d.actuators.map((a) => a.name));
  const accountTotals: AccountTotals = {
    farmCount: accessibleFarms.length,
    farmNames: accessibleFarms.map((f) => f.name),
    zoneCount: accessibleZoneIds.length,
    cropCount: accessibleFarms.reduce((acc, f) => acc + f.zones.reduce((zAcc, z) => zAcc + z.crops.length, 0), 0),
    deviceCount: allAccessibleDevices.length,
    onlineDeviceCount: allAccessibleDevices.filter((d) => d.connectionStatus === "ONLINE").length,
    pumpCount: allAccessiblePumps.length,
    pumpNames: allAccessiblePumps,
    sensorCount: allAccessibleDevices.reduce((acc, d) => acc + d._count.sensors, 0),
    openAlertCount: totalOpenAlerts,
  };

  const promptText = [
    `Tổng quan toàn bộ tài khoản đang đăng nhập: ${accountTotals.farmCount} trang trại (${accountTotals.farmNames.join(", ") || "chưa có"}), ${accountTotals.zoneCount} khu vực, ${accountTotals.cropCount} cây trồng, ${accountTotals.deviceCount} thiết bị (${accountTotals.onlineDeviceCount} trực tuyến), ${accountTotals.sensorCount} cảm biến, ${accountTotals.pumpCount} máy bơm (${accountTotals.pumpNames.join(", ") || "chưa có"}), ${accountTotals.openAlertCount} cảnh báo đang mở.`,
    `Chi tiết từng trang trại và số cây trồng trong mỗi khu vực:\n${farmBreakdownLines.join("\n")}`,
    `Trang trại đang xem: ${zone.farm.name}${zone.farm.address ? ` (${zone.farm.address})` : ""}`,
    `Khu vực đang xem: ${zone.name}${zone.areaHectares ? ` - diện tích ${zone.areaHectares} ha` : ""}`,
    `Thời điểm phân tích (UTC): ${new Date().toISOString()}`,
    `Cây trồng trong khu vực đang xem:\n${cropLines.join("\n")}`,
    `Thiết bị IoT trong khu vực đang xem:\n${deviceLines.join("\n")}`,
    `Số liệu cảm biến thực tế tại khu vực đang xem:\n${sensorLines.join("\n")}`,
    `Hệ thống tưới & luật tự động:\n${pumpLines.length > 0 ? pumpLines.join("\n") : "- Chưa gắn máy bơm"}`,
    `Cảnh báo đang mở tại khu vực đang xem:\n${alertLines.join("\n")}`,
  ].join("\n\n");

  const firstActuator = zone.devices.flatMap((d) => d.actuators)[0] ?? null;
  const firstRule = firstActuator?.automationRules[0] ?? null;

  return {
    zoneId: zone.id,
    zoneName: zone.name,
    zoneAreaHectares: zone.areaHectares ? Number(zone.areaHectares) : null,
    farmName: zone.farm.name,
    farmAddress: zone.farm.address,
    farmZoneCount: zone.farm._count.zones,
    cropNames: zone.crops.map((c) => c.name),
    crops: zone.crops,
    devices: zone.devices.map((d) => ({
      name: d.name,
      deviceCode: d.deviceCode,
      connectionStatus: d.connectionStatus,
    })),
    sensorCount: sensorSnapshots.length,
    openAlertCount: openAlerts.length,
    sensors: sensorSnapshots,
    pumpName: firstActuator?.name ?? null,
    pumpState: firstActuator?.currentState ?? "UNKNOWN",
    automationRule: firstRule,
    accountTotals,
    farmBreakdown,
    promptText,
  };
}

async function postToAiEndpoint(
  provider: "groq" | "gemini",
  apiKey: string,
  model: string,
  systemInstruction: string,
  userPrompt: string,
  options: { jsonMode?: boolean; temperature?: number },
  signal: AbortSignal
): Promise<Response> {
  if (env.aiRelayUrl) {
    try {
      const relayRes = await fetch(env.aiRelayUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          provider,
          apiKey,
          model,
          systemInstruction,
          userPrompt,
          jsonMode: Boolean(options.jsonMode),
          temperature: options.temperature ?? 0.35,
        }),
      });
      if (relayRes.status !== 404) {
        return relayRes;
      }
    } catch {
    }
  }

  if (provider === "groq") {
    return fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal,
      body: JSON.stringify({
        model,
        temperature: options.temperature ?? 0.35,
        ...(options.jsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: userPrompt },
        ],
      }),
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  return fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: options.temperature ?? 0.35,
        ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    }),
  });
}

async function callGroq(
  systemInstruction: string,
  userPrompt: string,
  options: { jsonMode?: boolean; temperature?: number } = {}
): Promise<{ text: string; model: string }> {
  const candidates = [...new Set([env.groqModel, "llama-3.3-70b-versatile", "llama-3.1-8b-instant"].filter(Boolean))];
  let lastError: AppError | null = null;

  for (const model of candidates) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_500);
    try {
      const response = await postToAiEndpoint(
        "groq",
        env.groqApiKey,
        model,
        systemInstruction,
        userPrompt,
        options,
        controller.signal
      );

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        console.warn(`[AI] Groq model=${model} status=${response.status} body=${errBody.slice(0, 220)}`);
        if (response.status === 404 || response.status === 503) {
          lastError = new AppError(503, `Groq ${model} HTTP ${response.status}: ${errBody.slice(0, 120)}`);
          continue;
        }
        if (response.status === 429) {
          lastError = new AppError(429, `Groq ${model} HTTP 429: ${errBody.slice(0, 120)}`);
          continue;
        }
        if (response.status === 401 || response.status === 403) {
          throw new AppError(502, `Groq HTTP ${response.status}: ${errBody.slice(0, 120)}`);
        }
        throw new AppError(502, `Groq ${model} HTTP ${response.status}: ${errBody.slice(0, 120)}`);
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payload.choices?.[0]?.message?.content?.trim();
      if (!text) {
        lastError = new AppError(502, "Trợ lý AI không trả về nội dung, vui lòng thử lại.");
        continue;
      }
      return { text, model };
    } catch (err) {
      if (err instanceof AppError) {
        if (err.statusCode === 502) throw err;
        lastError = err;
        continue;
      }
      if ((err as { name?: string })?.name === "AbortError") {
        lastError = new AppError(504, "Trợ lý AI phản hồi quá chậm, vui lòng thử lại.");
        continue;
      }
      lastError = new AppError(502, "Không thể kết nối tới dịch vụ AI, vui lòng thử lại sau.");
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError ?? new AppError(502, "Không thể kết nối tới dịch vụ AI.");
}

// Điều phối gọi mô hình AI ngoài (ưu tiên Groq nếu có, mặc định dùng Google Gemini)
async function callAiProvider(
  systemInstruction: string,
  userPrompt: string,
  options: { jsonMode?: boolean; temperature?: number } = {}
): Promise<{ text: string; model: string }> {
  let groqError: unknown = null;
  if (env.groqApiKey) {
    try {
      return await callGroq(systemInstruction, userPrompt, options);
    } catch (err) {
      groqError = err;
      if (!env.geminiApiKey) throw err;
    }
  }
  if (env.geminiApiKey) {
    try {
      return await callGemini(systemInstruction, userPrompt, options);
    } catch (gemErr) {
      const gMsg = groqError instanceof Error ? groqError.message : String(groqError ?? "no-groq-key");
      const mMsg = gemErr instanceof Error ? gemErr.message : String(gemErr);
      throw new AppError(503, `groq=[${gMsg}] | gemini=[${mMsg}]`);
    }
  }
  if (groqError) throw groqError;
  throw new AppError(
    503,
    "Trợ lý AI chưa được kích hoạt (chưa cấu hình GROQ_API_KEY hoặc GEMINI_API_KEY trên máy chủ)."
  );
}

let cachedGeminiModels: string[] | null = null;

async function resolveGeminiModels(apiKey: string): Promise<string[]> {
  if (cachedGeminiModels && cachedGeminiModels.length > 0) {
    return cachedGeminiModels;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6_000);
  try {
    let res: Response;
    if (env.aiRelayUrl) {
      res = await fetch(env.aiRelayUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ provider: "gemini-models", apiKey }),
      });
    } else {
      res = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
        method: "GET",
        headers: { "x-goog-api-key": apiKey },
        signal: controller.signal,
      });
    }
    if (res.ok) {
      const data = (await res.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      const flashModels = (data.models ?? [])
        .filter(
          (m) =>
            m.name &&
            m.supportedGenerationMethods?.includes("generateContent") &&
            /gemini/i.test(m.name) &&
            /flash/i.test(m.name) &&
            !/2\.5|2\.0|1\.5|image|tts|audio|live|robotics|computer-use/i.test(m.name)
        )
        .map((m) => m.name!.replace(/^models\//, ""))
        .sort((a, b) => {
          const aLite = /lite/i.test(a) ? 0 : 1;
          const bLite = /lite/i.test(b) ? 0 : 1;
          if (aLite !== bLite) return aLite - bLite;
          return b.localeCompare(a);
        })
        .slice(0, 3);
      if (flashModels.length > 0) {
        cachedGeminiModels = flashModels;
        return flashModels;
      }
    }
  } catch {
  } finally {
    clearTimeout(timeout);
  }

  return ["gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-flash-latest"];
}

// Gọi Google Gemini API (tự chọn model Flash khả dụng, có timeout bảo vệ)
async function callGemini(
  systemInstruction: string,
  userPrompt: string,
  options: { jsonMode?: boolean; temperature?: number } = {}
): Promise<{ text: string; model: string }> {
  if (!env.geminiApiKey) {
    throw new AppError(
      503,
      "Trợ lý AI chưa được kích hoạt (chưa cấu hình GEMINI_API_KEY trên máy chủ)."
    );
  }

  const queue = await resolveGeminiModels(env.geminiApiKey);
  let lastError: AppError | null = null;

  for (const model of queue) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_500);
    try {
      const response = await postToAiEndpoint(
        "gemini",
        env.geminiApiKey,
        model,
        systemInstruction,
        userPrompt,
        options,
        controller.signal
      );

      if (!response.ok) {
        const errBody = await response.text().catch(() => "");
        console.warn(`[AI] Gemini model=${model} status=${response.status} body=${errBody.slice(0, 220)}`);
        if (response.status === 404 || response.status === 503 || response.status === 429) {
          lastError = new AppError(
            response.status === 429 ? 429 : 503,
            `Gemini ${model} HTTP ${response.status}: ${errBody.slice(0, 140)}`
          );
          continue;
        }
        if (response.status === 400 || response.status === 401 || response.status === 403) {
          throw new AppError(502, `Gemini ${model} HTTP ${response.status}: ${errBody.slice(0, 160)}`);
        }
        throw new AppError(502, "Không thể kết nối tới dịch vụ AI vào lúc này.");
      }

      const payload = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
      if (!text) {
        lastError = new AppError(502, "Trợ lý AI không trả về nội dung, vui lòng thử lại.");
        continue;
      }
      return { text, model };
    } catch (err) {
      if (err instanceof AppError) {
        if (err.statusCode === 502) throw err;
        lastError = err;
        continue;
      }
      if ((err as { name?: string })?.name === "AbortError") {
        lastError = new AppError(504, "Trợ lý AI phản hồi quá chậm, vui lòng thử lại.");
        continue;
      }
      lastError = new AppError(502, "Không thể kết nối tới dịch vụ AI, vui lòng thử lại sau.");
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError ?? new AppError(502, "Không thể kết nối tới dịch vụ AI.");
}

// Chuẩn hóa JSON trả về từ Gemini sang cấu trúc báo cáo (status, headline, summary, recommendations)
function parseAnalysisJson(raw: string): Omit<ZoneAiAnalysis, "generatedAt" | "model" | "contextSummary"> {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as Partial<{
    status: string;
    headline: string;
    summary: string;
    irrigationAdvice: string;
    recommendations: unknown[];
  }>;

  const status: AiHealthStatus =
    parsed.status === "CRITICAL" || parsed.status === "WARNING" || parsed.status === "GOOD"
      ? parsed.status
      : "WARNING";

  const recommendations = Array.isArray(parsed.recommendations)
    ? parsed.recommendations.map((item) => String(item).trim()).filter(Boolean).slice(0, 5)
    : [];

  return {
    status,
    headline: String(parsed.headline ?? "Đánh giá môi trường khu vực").trim(),
    summary: String(parsed.summary ?? "Đã hoàn tất phân tích dựa trên dữ liệu cảm biến hiện tại.").trim(),
    irrigationAdvice: String(
      parsed.irrigationAdvice ?? "Tiếp tục theo dõi độ ẩm đất và giữ ngưỡng tưới tự động phù hợp với cây trồng."
    ).trim(),
    recommendations:
      recommendations.length > 0
        ? recommendations
        : ["Theo dõi thường xuyên độ ẩm đất và nhiệt độ khu vực trong khung giờ nắng cao điểm."],
  };
}

// Tầng dự phòng phân tích khu vực (Smart Agronomist Engine) khi API AI ngoài quá tải/mất mạng
function buildFallbackAnalysis(
  context: ZoneContextBundle
): Omit<ZoneAiAnalysis, "generatedAt" | "model" | "contextSummary"> {
  const byType = new Map(context.sensors.map((s) => [s.type, s]));
  const temp = byType.get("TEMP")?.latestValue ?? null;
  const hum = byType.get("HUMIDITY")?.latestValue ?? null;
  const light = byType.get("LIGHT")?.latestValue ?? null;
  const soil = byType.get("SOIL_MOISTURE")?.latestValue ?? null;
  const cropLabel = context.cropNames.length > 0 ? context.cropNames.join(", ") : "cây trồng trong khu vực";

  let status: AiHealthStatus = "GOOD";
  const issues: string[] = [];
  const recs: string[] = [];

  if (soil !== null && soil < 30) {
    status = "CRITICAL";
    issues.push(`độ ẩm đất thấp (${soil}%)`);
    recs.push(`Cần tưới bổ sung sớm vì độ ẩm đất hiện tại chỉ đạt ${soil}%, dưới mức an toàn cho ${cropLabel}.`);
  } else if (soil !== null && soil > 80) {
    status = status === "GOOD" ? "WARNING" : status;
    issues.push(`độ ẩm đất cao (${soil}%)`);
    recs.push(`Tạm ngưng tưới và kiểm tra thoát nước vì độ ẩm đất đang ở mức cao (${soil}%).`);
  } else if (soil !== null) {
    recs.push(`Độ ẩm đất đang ổn định ở mức ${soil}%, phù hợp duy trì lịch tưới tự động hiện tại.`);
  }

  if (temp !== null && temp > 35) {
    status = "CRITICAL";
    issues.push(`nhiệt độ cao (${temp}°C)`);
    recs.push(`Nhiệt độ không khí đang cao (${temp}°C), nên che lưới giảm nắng hoặc tưới mát vào đầu giờ sáng và chiều mát.`);
  } else if (temp !== null && temp < 15) {
    status = status === "GOOD" ? "WARNING" : status;
    issues.push(`nhiệt độ thấp (${temp}°C)`);
    recs.push(`Nhiệt độ khá thấp (${temp}°C), hạn chế tưới nước vào buổi tối để tránh lạnh rễ.`);
  }

  if (hum !== null && hum > 85) {
    status = status === "GOOD" ? "WARNING" : status;
    issues.push(`độ ẩm không khí cao (${hum}%)`);
    recs.push(`Độ ẩm không khí cao (${hum}%), tăng thông thoáng khu vực để hạn chế nấm bệnh trên lá.`);
  }

  if (context.openAlertCount > 0 && status === "GOOD") {
    status = "WARNING";
  }

  if (recs.length < 3) {
    recs.push("Tiếp tục theo dõi biểu đồ lịch sử cảm biến 24 giờ qua để phát hiện sớm biến động bất thường.");
  }
  if (recs.length < 3) {
    recs.push("Kiểm tra định kỳ nguồn nước, đầu lọc và trạng thái hoạt động của máy bơm trong khu vực.");
  }

  const metricsSummary = [
    temp !== null ? `nhiệt độ ${temp}°C` : null,
    hum !== null ? `độ ẩm không khí ${hum}%` : null,
    soil !== null ? `độ ẩm đất ${soil}%` : null,
    light !== null ? `ánh sáng ${light} lux` : null,
  ]
    .filter(Boolean)
    .join(", ");

  const headline =
    status === "CRITICAL"
      ? `${context.zoneName} cần xử lý sớm: ${issues.join(", ")}`
      : status === "WARNING"
        ? `${context.zoneName} cần theo dõi thêm các chỉ số môi trường`
        : `Môi trường ${context.zoneName} đang ổn định cho ${cropLabel}`;

  const summary =
    metricsSummary
      ? `Tại ${context.zoneName} (${context.farmName}), chỉ số hiện tại ghi nhận ${metricsSummary}. ${
          issues.length > 0
            ? `Cần chú ý tình trạng ${issues.join(" và ")} để bảo vệ ${cropLabel}.`
            : `Các thông số đang nằm trong ngưỡng thuận lợi cho sự phát triển của ${cropLabel}.`
        }`
      : `Khu vực ${context.zoneName} hiện chưa có đủ số liệu cảm biến mới để đánh giá chi tiết.`;

  const startTh = context.automationRule?.startThreshold ?? 30;
  const stopTh = context.automationRule?.stopThreshold ?? 45;
  const irrigationAdvice =
    soil !== null && soil < startTh
      ? `Độ ẩm đất (${soil}%) đang thấp hơn ngưỡng bật (${startTh}%). Khuyến nghị bật bơm tưới đến khi đạt khoảng ${stopTh}%.`
      : `Khuyến nghị duy trì ngưỡng tưới tự động bật khi độ ẩm đất < ${startTh}% và tắt khi >= ${stopTh}% cho ${cropLabel}.`;

  return { status, headline, summary, irrigationAdvice, recommendations: recs.slice(0, 4) };
}

// Tầng dự phòng hỏi đáp tức thì: kiểm tra phạm vi nông nghiệp/hệ thống và trả lời từ dữ liệu thật
function buildFallbackChatAnswer(context: ZoneContextBundle, question: string): string {
  const q = question.trim().toLowerCase();
  const byType = new Map(context.sensors.map((s) => [s.type, s]));
  const temp = byType.get("TEMP")?.latestValue ?? null;
  const hum = byType.get("HUMIDITY")?.latestValue ?? null;
  const light = byType.get("LIGHT")?.latestValue ?? null;
  const soil = byType.get("SOIL_MOISTURE")?.latestValue ?? null;
  const cropLabel = context.cropNames.length > 0 ? context.cropNames.join(", ") : "cây trồng trong khu vực";

  // 1. Chào hỏi / hỏi khả năng của trợ lý (tránh khớp nhầm "hiện tại" với "hi")
  if (/^(xin chào|chào bạn|chào|hello|hi|hey)(\s|!|,|\?|$)/.test(q) || /(bạn là ai|bạn làm được gì|hỗ trợ những gì|giúp được gì)/.test(q)) {
    return `Xin chào! Mình là trợ lý AI của hệ thống Nông nghiệp Thông minh cho ${context.zoneName} (${context.farmName}). Bạn có thể hỏi mình về số liệu cảm biến, tưới tiêu, số lượng cây trồng/thiết bị trong khu vực, hoặc cách sử dụng các chức năng như tạo khu vực, thêm thiết bị, cài tưới tự động và xuất báo cáo PDF/CSV.`;
  }

  // 2. Kiểm tra phạm vi: nông nghiệp + dữ liệu trang trại + hướng dẫn sử dụng hệ thống
  const inDomain =
    /(tưới|bơm|nước|lượng nước|bao lâu|mấy phút|mấy giây|độ ẩm|ẩm đất|nhiệt độ|nóng|lạnh|ánh sáng|nắng|lux|cây|cà chua|rau|trồng|thu hoạch|bệnh|sâu|lá|phân|đất|cảm biến|thiết bị|esp32|mqtt|cảnh báo|bất thường|ngưỡng|tự động|khu vực|từng khu|mỗi khu|trang trại|môi trường|chỉ số|tình hình|trạng thái|khuyến nghị|đề xuất|phân tích|nông nghiệp|chăm sóc|hệ thống|chức năng|báo cáo|pdf|csv|excel|nhân viên|phân quyền|tài khoản|mật khẩu|otp|đăng nhập|đăng ký|nhật ký|biểu đồ|lịch sử|diện tích|ở đâu|địa chỉ|làm sao|cách |hướng dẫn|thêm |tạo |xóa |sửa |kết nối)/.test(
      q
    );

  const clearlyOffTopic =
    /(ngày bao nhiêu|mấy giờ|thứ mấy|năm nào|thủ đô|bóng đá|giá vàng|chứng khoán|viết thơ|kể chuyện|dịch tiếng|bằng mấy|ai là tổng thống|thời tiết hà nội|xổ số)/.test(
      q
    );

  if (!inDomain || clearlyOffTopic) {
    return `Mình là trợ lý AI chuyên hỗ trợ về hệ thống Nông nghiệp Thông minh và dữ liệu của ${context.zoneName} (${context.farmName}), nên không trả lời các câu hỏi ngoài lĩnh vực này. Bạn có thể hỏi về cảm biến, cây trồng, thiết bị, tưới tiêu hoặc hướng dẫn sử dụng hệ thống nhé!`;
  }

  // 3. Hỏi đáp về HƯỚNG DẪN SỬ DỤNG HỆ THỐNG
  if (/(báo cáo|pdf|csv|excel|xuất file)/.test(q)) {
    return "Để xuất báo cáo, bạn vào mục Báo cáo trên thanh menu, chọn khoảng thời gian và trang trại/khu vực cần thống kê, sau đó bấm Xuất báo cáo PDF (gồm đầy đủ biểu đồ và số liệu) hoặc tải file CSV tương ứng (Cảm biến, Cảnh báo, Tưới tiêu, Nhật ký).";
  }

  if (/(phân quyền|nhân viên|staff|quyền tưới)/.test(q)) {
    return "Hệ thống có 3 vai trò: Quản trị viên (ADMIN), Chủ trang trại (FARM_OWNER) và Nhân viên (STAFF). Để phân quyền cho nhân viên, Chủ trang trại hoặc Admin vào chi tiết Trang trại -> mục Nhân viên được phân công -> thêm nhân viên và bật/tắt tùy chọn Cho phép điều khiển tưới.";
  }

  if (/(mật khẩu|otp|đăng ký|đăng nhập|tài khoản)/.test(q)) {
    return "Hệ thống hỗ trợ đăng ký tài khoản và khôi phục mật khẩu bằng mã OTP 6 chữ số gửi trực tiếp qua email. Sau khi đăng nhập, bạn có thể vào mục Tài khoản / Hồ sơ để cập nhật thông tin cá nhân hoặc đổi mật khẩu bất kỳ lúc nào.";
  }

  if (/(làm sao|cách |hướng dẫn).*(thêm|tạo).*(thiết bị|cảm biến|máy bơm)/.test(q)) {
    return "Để thêm thiết bị mới, bạn vào mục Thiết bị -> bấm Thêm thiết bị, chọn Khu vực đang Hoạt động và nhập đúng Mã thiết bị (trùng với mã trên mạch ESP32). Sau đó mở chi tiết thiết bị để thêm 4 cảm biến (TEMP_01, HUM_01, LIGHT_01, SOIL_01) và máy bơm (PUMP_01).";
  }

  if (/(làm sao|cách |hướng dẫn).*(thêm|tạo).*(khu vực|trang trại|cây)/.test(q)) {
    return "Bạn tạo theo thứ tự phân cấp: vào Trang trại -> Thêm trang trại (đảm bảo trạng thái là Hoạt động) -> vào Khu vực -> Thêm khu vực và chọn trang trại vừa tạo -> sau đó vào Cây trồng hoặc chi tiết khu vực để thêm cây trồng.";
  }

  if (/(làm sao|cách |hướng dẫn).*(tưới tự động|luật|ngưỡng)/.test(q)) {
    return "Để cài tưới tự động, bạn vào mục Điều khiển tưới -> chọn tab Luật tự động -> tạo hoặc chỉnh sửa luật với 2 ngưỡng độ ẩm đất (ngưỡng bật khi đất khô và ngưỡng tắt khi đủ ẩm) rồi bật công tắc kích hoạt. Khi bạn bật/tắt bơm thủ công, hệ thống sẽ ưu tiên thao tác tay trong 15 phút trước khi tự động chạy lại.";
  }

  if (/(hệ thống.*(chức năng|làm được|hoạt động)|giới thiệu hệ thống)/.test(q)) {
    return "Hệ thống Nông nghiệp Thông minh kết nối mạch ESP32 qua giao thức MQTT TLS lên máy chủ và SQL Server, đồng bộ thời gian thực với Website và ứng dụng di động. Các chức năng chính gồm: giám sát 4 cảm biến, xem biểu đồ lịch sử, cảnh báo vượt ngưỡng, điều khiển máy bơm thủ công/tự động, quản lý trang trại-khu vực-cây trồng-nhân viên và xuất báo cáo PDF/Excel.";
  }

  // 4. Hỏi đáp về DỮ LIỆU THẬT TRONG HỆ THỐNG (Toàn trang trại + Từng khu vực)
  const totals = context.accountTotals;
  const formatFarmZones = () =>
    context.farmBreakdown
      .map((f) => {
        if (f.zones.length === 0) return `${f.farmName} (0 khu vực)`;
        const detail = f.zones
          .map(
            (z) =>
              `${z.zoneName}: ${z.cropCount} cây${z.cropNames.length > 0 ? ` (${z.cropNames.join(", ")})` : ""}`
          )
          .join("; ");
        return `${f.farmName} có ${f.zones.length} khu vực — ${detail}`;
      })
      .join(" | ");

  if (/(mỗi khu vực|từng khu vực|danh sách khu vực)/.test(q) || (/(mấy khu vực|bao nhiêu khu vực)/.test(q) && /(cây|trồng)/.test(q))) {
    return `Toàn bộ phạm vi bạn quản lý có ${totals.farmCount} trang trại, ${totals.zoneCount} khu vực và ${totals.cropCount} cây trồng. Chi tiết từng khu vực: ${formatFarmZones()}.`;
  }

  if (/(mấy trang trại|bao nhiêu trang trại|danh sách trang trại|những trang trại)/.test(q)) {
    return `Hiện tại tài khoản của bạn đang quản lý ${totals.farmCount} trang trại với tổng cộng ${totals.zoneCount} khu vực và ${totals.cropCount} cây trồng (${formatFarmZones()}).`;
  }

  if (/(mấy máy bơm|bao nhiêu máy bơm|mấy bơm|bao nhiêu bơm|danh sách máy bơm)/.test(q)) {
    const zonePumpText = context.pumpName
      ? `Riêng tại ${context.zoneName} có 1 máy bơm (${context.pumpName}, hiện đang ${
          context.pumpState === "ON" ? "Bật" : context.pumpState === "OFF" ? "Tắt" : "Chưa xác định"
        }).`
      : `Riêng tại ${context.zoneName} hiện chưa lắp đặt máy bơm nào.`;
    return `Trên toàn hệ thống bạn đang quản lý có tổng cộng ${totals.pumpCount} máy bơm${
      totals.pumpNames.length > 0 ? ` (${totals.pumpNames.join(", ")})` : ""
    }. ${zonePumpText}`;
  }

  if (/(mấy cây|bao nhiêu cây|trồng cây gì|loại cây|danh sách cây|cây trồng)/.test(q) && !/(tưới|nước|bao lâu)/.test(q)) {
    return `Chi tiết cây trồng theo từng khu vực: ${formatFarmZones()} (tổng cộng ${totals.cropCount} cây trồng).`;
  }

  if (/(mấy thiết bị|bao nhiêu thiết bị|thiết bị nào|esp32|online|offline|mấy cảm biến|bao nhiêu cảm biến)/.test(q)) {
    const devText =
      context.devices.length > 0
        ? context.devices
            .map((d) => `${d.name} (${d.deviceCode}: ${d.connectionStatus === "ONLINE" ? "Trực tuyến" : "Ngoại tuyến"})`)
            .join("; ")
        : "chưa có thiết bị nào";
    return `Toàn tài khoản hiện có ${totals.deviceCount} thiết bị (${totals.onlineDeviceCount} trực tuyến), ${totals.sensorCount} cảm biến và ${totals.pumpCount} máy bơm. Riêng tại ${context.zoneName} có ${context.devices.length} thiết bị (${devText}) và ${context.sensorCount} cảm biến hoạt động.`;
  }

  if (/(mấy khu vực|bao nhiêu khu vực|diện tích|địa chỉ|ở đâu)/.test(q)) {
    return `Chi tiết các khu vực trong trang trại: ${formatFarmZones()}. Khu vực đang xem là ${context.zoneName}${
      context.zoneAreaHectares ? ` (diện tích ${context.zoneAreaHectares} ha)` : ""
    }.`;
  }

  if (/(luật tự động|ngưỡng bật|ngưỡng tắt|cài đặt tưới)/.test(q)) {
    if (!context.automationRule) {
      return `Khu vực ${context.zoneName} hiện chưa cài đặt luật tưới tự động nào. Bạn có thể vào mục Điều khiển tưới để tạo luật mới.`;
    }
    const r = context.automationRule;
    return `Luật tưới tự động "${r.name}" tại ${context.zoneName} hiện đang ${
      r.enabled ? "BẬT" : "TẮT"
    }: hệ thống tự bật máy bơm khi độ ẩm đất dưới ${r.startThreshold}% và tự tắt khi đạt từ ${r.stopThreshold}% trở lên.`;
  }

  const analysis = buildFallbackAnalysis(context);

  // 5. Trả lời đúng trọng tâm từng cảm biến / nghiệp vụ nông nghiệp
  if (/(nhiệt độ|nóng|lạnh)/.test(q) && !/(độ ẩm|tưới|ánh sáng)/.test(q)) {
    return temp !== null
      ? `Nhiệt độ hiện tại tại ${context.zoneName} là ${temp}°C. ${
          temp > 35
            ? `Mức này khá nóng đối với ${cropLabel}, bạn nên che nắng hoặc tưới mát vào sáng sớm và chiều mát.`
            : temp < 15
              ? `Nhiệt độ đang khá thấp, cần hạn chế tưới vào buổi tối để tránh lạnh rễ ${cropLabel}.`
              : `Mức nhiệt độ này đang ở ngưỡng phù hợp cho ${cropLabel} phát triển ổn định.`
        }`
      : `Hiện chưa ghi nhận dữ liệu cảm biến nhiệt độ mới tại ${context.zoneName}.`;
  }

  if (/(ánh sáng|nắng|lux)/.test(q) && !/(độ ẩm|tưới|nhiệt độ)/.test(q)) {
    return light !== null
      ? `Cường độ ánh sáng hiện tại tại ${context.zoneName} là ${light} lux. ${
          light < 200
            ? "Mức ánh sáng đang thấp (có thể là buổi tối hoặc trời râm)."
            : light > 40000
              ? `Ánh sáng đang rất mạnh, nên lưu ý che lưới giảm nắng gắt cho ${cropLabel}.`
              : `Cường độ ánh sáng hiện tại phù hợp cho quá trình quang hợp của ${cropLabel}.`
        }`
      : `Hiện chưa ghi nhận dữ liệu cảm biến ánh sáng mới tại ${context.zoneName}.`;
  }

  if (/(độ ẩm không khí)/.test(q)) {
    return hum !== null
      ? `Độ ẩm không khí hiện tại tại ${context.zoneName} là ${hum}%. ${
          hum > 85
            ? `Độ ẩm không khí cao dễ phát sinh nấm bệnh, nên giữ khu vực thông thoáng cho ${cropLabel}.`
            : hum < 40
              ? "Không khí đang khá khô, cần theo dõi thêm độ ẩm đất để bù nước kịp thời."
              : `Độ ẩm không khí đang ở mức thuận lợi cho ${cropLabel}.`
        }`
      : `Hiện chưa ghi nhận dữ liệu độ ẩm không khí mới tại ${context.zoneName}.`;
  }

  if (/(tưới|bơm|nước|lượng nước|ẩm đất|bao lâu|mấy phút|mấy giây)/.test(q)) {
    const startTh = context.automationRule?.startThreshold ?? 35;
    const stopTh = context.automationRule?.stopThreshold ?? 55;
    if (soil === null) {
      return `Hiện tại mình chưa nhận được chỉ số độ ẩm đất mới ở ${context.zoneName}. Thông thường với ${cropLabel}, bạn nên tưới đều vào sáng sớm và chiều mát, mỗi lần khoảng 5–10 phút để giữ đất ẩm vừa phải quanh gốc.`;
    }
    if (soil < startTh) {
      const deficit = Math.max(5, Math.round(stopTh - soil));
      const suggestedDuration = deficit >= 30 ? "5–10 phút" : deficit >= 15 ? "3–5 phút" : "2–3 phút";
      return `Đất ở ${context.zoneName} hiện đang khá khô (độ ẩm khoảng ${soil}%), nên bạn cần tưới bổ sung cho ${cropLabel} ngay bây giờ. Bạn có thể tưới khoảng ${suggestedDuration} (tầm 1–2 lít nước cho mỗi gốc trưởng thành), chia đều quanh gốc để đất thấm ẩm sâu khoảng ${stopTh}% là đẹp nhất.`;
    }
    if (soil < stopTh) {
      return `Độ ẩm đất ở ${context.zoneName} đang ở mức trung bình (${soil}%), ${cropLabel} chưa bị thiếu nước gấp. Nếu trời nắng nóng${
        temp !== null && temp > 33 ? ` (${temp}°C)` : ""
      }, bạn chỉ cần tưới nhẹ khoảng 2–3 phút vào chiều mát cho mát rễ, còn không thì cứ theo dõi thêm nhé.`;
    }
    return `Đất ở ${context.zoneName} hiện đã khá ẩm (${soil}%), nên bạn chưa cần tưới thêm cho ${cropLabel} lúc này để tránh ngập úng và nấm rễ. Đợi đất se khô bớt rồi hãy tưới lại vào sáng sớm hoặc chiều mát.`;
  }

  if (/(bất thường|cảnh báo|lỗi|nguy)/.test(q)) {
    return `${analysis.headline}. Hiện khu vực có ${context.openAlertCount} cảnh báo đang mở. ${analysis.recommendations[0] ?? ""}`;
  }

  if (/(cây|cà chua|hợp|phù hợp|chăm sóc)/.test(q)) {
    return `${analysis.summary} ${analysis.recommendations[0] ?? ""} ${analysis.irrigationAdvice}`;
  }

  return `${analysis.summary} ${analysis.irrigationAdvice}`;
}

export const aiService = {
  // Bước 2A (Phân tích khu vực): gửi ngữ cảnh cho Gemini
  async analyzeZone(zoneId: string, actor: ResourceActor): Promise<ZoneAiAnalysis> {
    const context = await buildZoneContext(zoneId, actor);

    const systemInstruction =
      "Bạn là kỹ sư nông nghiệp thông minh tư vấn cho nông dân Việt Nam. " +
      "Chỉ dựa vào số liệu thực tế được cung cấp (không tự thêm số liệu). " +
      "Trả về DUY NHẤT một đối tượng JSON hợp lệ (không thêm markdown) theo cấu trúc:\n" +
      '{"status":"GOOD|WARNING|CRITICAL","headline":"tiêu đề ngắn 6-12 từ","summary":"nhận xét tổng quan 2-3 câu nêu rõ các chỉ số thực tế","irrigationAdvice":"đề xuất cụ thể ngưỡng bật/tắt tưới phù hợp với loại cây hiện tại trong 1-2 câu","recommendations":["khuyến nghị 1","khuyến nghị 2","khuyến nghị 3"]}';

    let structured: Omit<ZoneAiAnalysis, "generatedAt" | "model" | "contextSummary">;
    let model = "smart-agronomist-engine";
    try {
      const result = await callAiProvider(systemInstruction, context.promptText, {
        jsonMode: true,
        temperature: 0.3,
      });
      model = result.model;
      try {
        structured = parseAnalysisJson(result.text);
      } catch {
        structured = {
          status: "WARNING",
          headline: "Kết quả phân tích môi trường khu vực",
          summary: result.text.slice(0, 500),
          irrigationAdvice: "Kiểm tra lại độ ẩm đất hiện tại để điều chỉnh ngưỡng bật/tắt máy bơm phù hợp.",
          recommendations: ["Theo dõi tiếp diễn biến cảm biến trong 24 giờ tới."],
        };
      }
    } catch (err) {
      if (err instanceof AppError && err.statusCode === 502 && /không hợp lệ/i.test(err.message)) {
        throw err;
      }
      console.warn("[AI] External LLM unavailable, using instant agronomist engine:", err instanceof Error ? err.message : err);
      structured = buildFallbackAnalysis(context);
    }

    return {
      ...structured,
      generatedAt: new Date().toISOString(),
      model,
      contextSummary: {
        zoneId: context.zoneId,
        zoneName: context.zoneName,
        farmName: context.farmName,
        cropNames: context.cropNames,
        sensorCount: context.sensorCount,
        openAlertCount: context.openAlertCount,
      },
    };
  },

  // Bước 2B (Hỏi đáp có Domain Guardrail): chỉ trả lời về nông nghiệp & hệ thống từ dữ liệu thật, từ chối câu ngoài lề
  async chatZone(
    zoneId: string,
    question: string,
    history: ZoneAiChatMessage[] | undefined,
    actor: ResourceActor
  ): Promise<ZoneAiChatResponse> {
    const context = await buildZoneContext(zoneId, actor);

    const systemInstruction =
      "Bạn là kỹ sư nông nghiệp đồng hành cùng chủ trang trại, nói chuyện bằng tiếng Việt tự nhiên, gần gũi và đi thẳng vào trọng tâm (khoảng 3–5 câu ngắn gọn). " +
      "Phong cách trả lời: viết mượt mà như người thật tư vấn, KHÔNG nói kiểu máy móc hay đọc thuộc lòng cấu hình hệ thống (tuyệt đối không lặp kiểu 'Theo luật tự động, hệ thống sẽ bật khi dưới X% và tắt khi đạt Y%' trừ khi người dùng hỏi trực tiếp về cài đặt luật tự động). " +
      "Khi người dùng hỏi về lượng nước và thời gian tưới cho một loại cây (như cà chua, rau...), hãy tư vấn cụ thể bằng kiến thức nông học thực tế (lượng nước mỗi gốc/ngày, thời điểm tưới sáng sớm/chiều mát, thời lượng tưới khoảng bao nhiêu phút) rồi lồng ghép khéo léo tình trạng độ ẩm đất và nhiệt độ hiện tại của khu vực. " +
      "Bạn hỗ trợ 2 nhóm câu hỏi: (1) Mọi thông tin trong phạm vi trang trại của người dùng (các trang trại, từng khu vực và số lượng/tên cây trồng trong mỗi khu vực, thiết bị, cảnh báo, số liệu cảm biến thực tế, kỹ thuật chăm sóc và tưới tiêu); " +
      "(2) Hướng dẫn sử dụng hệ thống (tạo trang trại/khu vực/cây trồng, thêm thiết bị ESP32, cài tưới tự động, phân quyền nhân viên, xuất báo cáo PDF/Excel, xác thực OTP). " +
      "Nếu người dùng hỏi chuyện hoàn toàn ngoài lề (giải trí, toán học, tin tức...), hãy từ chối nhẹ nhàng trong 1 câu và gợi ý quay lại chủ đề trang trại. " +
      "Không dùng ký hiệu markdown phức tạp (không dùng dấu *, bảng hay tiêu đề #).";

    const historyText =
      history && history.length > 0
        ? `\n\nLịch sử hội thoại gần đây:\n${history
            .slice(-4)
            .map((m) => `${m.role === "user" ? "Người dùng" : "Trợ lý"}: ${m.content}`)
            .join("\n")}`
        : "";

    const prompt = `Dữ liệu thực tế của khu vực:\n${context.promptText}${historyText}\n\nCâu hỏi của người dùng: ${question}`;

    let answer: string;
    let model: string;
    let debugReason: string | undefined;

    try {
      const result = await callAiProvider(systemInstruction, prompt, {
        jsonMode: false,
        temperature: 0.55,
      });
      answer = result.text;
      model = result.model;
    } catch (err) {
      if (err instanceof AppError && err.statusCode === 502 && /không hợp lệ/i.test(err.message)) {
        throw err;
      }
      console.warn("[AI] External LLM unavailable for chat, using instant agronomist engine:", err instanceof Error ? err.message : err);
      answer = buildFallbackChatAnswer(context, question);
      model = "smart-agronomist-engine";
      debugReason = err instanceof Error ? err.message : String(err);
    }

    const userAt = new Date();
    const assistantAt = new Date(userAt.getTime() + 1);
    try {
      await prisma.aiChatMessage.createMany({
        data: [
          {
            userId: actor.id,
            zoneId,
            role: "user",
            content: question.trim().slice(0, 4000),
            createdAt: userAt,
          },
          {
            userId: actor.id,
            zoneId,
            role: "assistant",
            content: answer.slice(0, 4000),
            model,
            createdAt: assistantAt,
          },
        ],
      });
    } catch (persistErr) {
      console.warn("[AI] Could not persist chat history:", persistErr instanceof Error ? persistErr.message : persistErr);
    }

    return {
      answer,
      generatedAt: assistantAt.toISOString(),
      model,
      ...(debugReason ? { debugReason } : {}),
    } as ZoneAiChatResponse;
  },

  // Lấy lịch sử chat AI đã lưu trong SQL Server theo tài khoản và khu vực
  async getChatHistory(zoneId: string, actor: ResourceActor): Promise<Array<{ id: string; role: "user" | "assistant"; content: string; createdAt: string }>> {
    await farmAccessService.assertZoneReadable(zoneId, actor);
    const rows = await prisma.aiChatMessage.findMany({
      where: { userId: actor.id, zoneId },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: { id: true, role: true, content: true, createdAt: true },
    });
    return rows.reverse().map((row) => ({
      id: row.id,
      role: row.role === "user" ? "user" : "assistant",
      content: row.content,
      createdAt: row.createdAt.toISOString(),
    }));
  },

  // Xóa lịch sử chat AI của tài khoản hiện tại tại khu vực
  async clearChatHistory(zoneId: string, actor: ResourceActor): Promise<number> {
    await farmAccessService.assertZoneReadable(zoneId, actor);
    const result = await prisma.aiChatMessage.deleteMany({
      where: { userId: actor.id, zoneId },
    });
    return result.count;
  },
};
