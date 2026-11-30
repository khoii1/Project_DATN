import { ArrowUpRight, Droplets, Sprout, Sun, Thermometer } from "lucide-react";
import type { ReactNode } from "react";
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
  actions?: ReactNode;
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

export function SensorValueCard({ sensorId, type, value, name, alertSeverity, actions }: Props) {
  const Icon = icons[type];
  const meta = sensorMetadata[type];
  const hasValue = value !== null && Number.isFinite(value);

  const content = (
    <article
      className={`group flex h-full min-h-[146px] min-w-0 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 transition ${
        sensorId ? "hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md hover:shadow-slate-900/5" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${iconColors[type]}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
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

      <div className="mt-3 min-w-0">
        <p className="truncate text-[11px] font-bold uppercase tracking-wide text-slate-400" title={name || meta.label}>
          {name || meta.label}
        </p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          {hasValue ? `${value} ${meta.unit}` : "—"}
        </p>
      </div>

      {actions ? (
        <div className="mt-3 flex items-center justify-end gap-1 border-t border-slate-100 pt-2">
          {actions}
        </div>
      ) : sensorId ? (
        <div className="mt-3 flex items-center justify-end border-t border-slate-100 pt-2.5 text-xs font-semibold text-brand-700">
          <span className="inline-flex items-center gap-0.5 opacity-80 transition group-hover:opacity-100">
            Xem biểu đồ
            <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </div>
      ) : null}
    </article>
  );

  if (sensorId) {
    return (
      <Link to={`/sensors/history?sensorId=${encodeURIComponent(sensorId)}`} className="block h-full min-w-0">
        {content}
      </Link>
    );
  }
  return content;
}
