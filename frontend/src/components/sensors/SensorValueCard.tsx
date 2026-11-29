import { ArrowUpRight, Droplets, Sprout, Sun, Thermometer } from "lucide-react";
import { Link } from "react-router-dom";
import type { AlertSeverity } from "../../types/alert";
import { severityLabels } from "../../types/alert";
import type { SensorType } from "../../types/sensor";
import { sensorMetadata } from "../../types/sensor";

interface Props {
  sensorId?: string;
  type: SensorType;
  value: number | null;
  recordedAt: string | null;
  name?: string;
  alertSeverity?: AlertSeverity;
}

const icons: Record<SensorType, typeof Thermometer> = {
  TEMP: Thermometer,
  AIR_HUMIDITY: Droplets,
  SOIL_MOISTURE: Sprout,
  LIGHT: Sun,
};

const iconColors: Record<SensorType, string> = {
  TEMP: "bg-orange-50 text-orange-600 ring-1 ring-orange-100",
  AIR_HUMIDITY: "bg-sky-50 text-sky-600 ring-1 ring-sky-100",
  SOIL_MOISTURE: "bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100",
  LIGHT: "bg-amber-50 text-amber-600 ring-1 ring-amber-100",
};

const tones: Record<AlertSeverity, string> = {
  INFO: "bg-blue-50 text-blue-700",
  WARNING: "bg-amber-50 text-amber-700",
  CRITICAL: "bg-red-50 text-red-700",
};

export function SensorValueCard({ sensorId, type, value, recordedAt, name, alertSeverity }: Props) {
  const Icon = icons[type];
  const meta = sensorMetadata[type];
  const hasValue = value !== null && Number.isFinite(value);
  const measured = recordedAt ? new Date(recordedAt) : null;
  const validTime = measured !== null && Number.isFinite(measured.getTime());

  const content = (
    <article
      className={`group min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 transition ${
        sensorId ? "hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md hover:shadow-slate-900/5" : ""
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${iconColors[type]}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="break-words text-xs font-bold uppercase tracking-wide text-slate-400">
              {name || meta.label}
            </p>
            <p className="mt-1 text-xl font-bold text-slate-900">
              {hasValue ? `${value} ${meta.unit}` : "Chưa có dữ liệu"}
            </p>
          </div>
        </div>
        <span
          className={`rounded-full px-2 py-1 text-[10px] font-bold ${
            !hasValue
              ? "bg-slate-100 text-slate-600"
              : alertSeverity
                ? tones[alertSeverity]
                : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {!hasValue ? "Chưa có dữ liệu" : alertSeverity ? severityLabels[alertSeverity] : "Ổn định"}
        </span>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-500">
        <p className="truncate">
          {validTime
            ? `Cập nhật lúc ${new Intl.DateTimeFormat("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
                dateStyle: "short",
                timeStyle: "medium",
              }).format(measured)}`
            : recordedAt
              ? "Thời gian cập nhật chưa xác định"
              : "Đang chờ dữ liệu từ cảm biến"}
        </p>
        {sensorId && (
          <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-brand-700 opacity-75 transition group-hover:opacity-100">
            Biểu đồ
            <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        )}
      </div>
    </article>
  );

  if (sensorId) {
    return (
      <Link to={`/sensors/history?sensorId=${encodeURIComponent(sensorId)}`} className="block min-w-0">
        {content}
      </Link>
    );
  }
  return content;
}
