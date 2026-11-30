import { useCallback, useState } from "react";
import { usePolling } from "../../hooks/usePolling";
import { sensorService } from "../../services/sensor.service";
import type { ZoneLatestReading } from "../../types/sensor";
import { SensorValueCard } from "./SensorValueCard";

export function ZoneSensorOverview({ zoneId }: { zoneId: string }) {
  const [items, setItems] = useState<ZoneLatestReading[]>([]);
  const fetchMonitoring = useCallback((signal: AbortSignal) => sensorService.zoneLatest(zoneId, signal), [zoneId]);
  const { error, loading } = usePolling(fetchMonitoring, { enabled: !!zoneId, onReset: () => setItems([]), onSuccess: data => setItems(data.sensors) });

  return (
    <section className="surface-card p-5">
      <div>
        <h2 className="text-lg font-bold">Môi trường hiện tại</h2>
        <p className="mt-1 text-sm text-slate-500">Giá trị mới nhất theo thời điểm cảm biến ghi nhận.</p>
      </div>
      {error && <p role="status" className="mt-5 text-sm text-amber-700">{error}</p>}
      {loading ? (
        <p className="mt-5 text-sm text-slate-400">Đang tải dữ liệu...</p>
      ) : items.length === 0 ? (
        <p className="mt-5 text-sm text-slate-400">Chưa cấu hình cảm biến cho khu vực này.</p>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {items.map(item => (
            <SensorValueCard
              key={item.sensorId}
              sensorId={item.sensorId}
              type={item.type}
              name={item.name}
              value={item.value}
              recordedAt={item.recordedAt}
            />
          ))}
        </div>
      )}
    </section>
  );
}
