import { AlertTriangle, BarChart3, Cpu, Download, Droplets, Gauge, Map, RefreshCw, Sprout, Tractor, X } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '../../components/common/PageHeader';
import { VnDateInput, VnMultiDatePicker, dateToYmd, formatYmdToDmy } from '../../components/common/VnDatePicker';
import { getApiErrorMessage } from '../../services/api';
import { farmService } from '../../services/farm.service';
import { reportService } from '../../services/report.service';
import { zoneService } from '../../services/zone.service';
import { printVisualReport } from '../../utils/visual-report';
import type { Farm, Zone } from '../../types/farm';
import type { AlertReport, AutomationReport, IrrigationReport, ReportExportType, ReportOverview, ReportQuery, SensorReportItem } from '../../types/report';

type Preset = 'today' | '7days' | '30days' | 'custom';
type Tab = 'overview' | 'sensors' | 'alerts' | 'irrigation';
const sensorLabels: Record<string, string> = { TEMP: 'Nhiệt độ', AIR_HUMIDITY: 'Độ ẩm không khí', SOIL_MOISTURE: 'Độ ẩm đất', LIGHT: 'Ánh sáng' };
const formatNumber = (value: number | null | undefined, digits = 0) => value == null ? '—' : new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(value);
const formatDateTime = (value: string | null) => value ? new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)) : '—';

function rangeFor(preset: Exclude<Preset, 'custom'>) {
  const to = new Date(); const from = new Date(to);
  if (preset === 'today') from.setHours(0, 0, 0, 0);
  if (preset === '7days') { from.setDate(from.getDate() - 6); from.setHours(0, 0, 0, 0); }
  if (preset === '30days') { from.setDate(from.getDate() - 29); from.setHours(0, 0, 0, 0); }
  return { from, to };
}

export function ReportsPage() {
  const initial = rangeFor('7days');
  const [preset, setPreset] = useState<Preset>('7days');
  const [fromDate, setFromDate] = useState(dateToYmd(initial.from));
  const [toDate, setToDate] = useState(dateToYmd(initial.to));
  const [selectedDates, setSelectedDates] = useState<string[]>([dateToYmd(new Date())]);
  const [dateConfirmed, setDateConfirmed] = useState(false);
  const [farmId, setFarmId] = useState(''); const [zoneId, setZoneId] = useState(''); const [farms, setFarms] = useState<Farm[]>([]); const [zones, setZones] = useState<Zone[]>([]);
  const [query, setQuery] = useState<ReportQuery>({ from: initial.from.toISOString(), to: initial.to.toISOString() }); const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<ReportOverview | null>(null); const [sensors, setSensors] = useState<SensorReportItem[]>([]); const [alerts, setAlerts] = useState<AlertReport | null>(null); const [irrigation, setIrrigation] = useState<IrrigationReport | null>(null); const [automation, setAutomation] = useState<AutomationReport | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [exporting, setExporting] = useState<ReportExportType | ''>('');
  const [loadedQuery, setLoadedQuery] = useState<ReportQuery | null>(null);
  const [appliedScope, setAppliedScope] = useState({ farmName: 'Tất cả trang trại', zoneName: 'Tất cả khu vực' });

  useEffect(() => { void farmService.list({ limit: 100 }).then((data) => setFarms(data.items)).catch(() => setError('Không thể tải danh sách trang trại')); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setZones([]); setLookupError('');
    if (!farmId) { setZoneId(''); return; }
    void zoneService.list({ farmId, limit: 100 }, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setZones(data.items); setZoneId((current) => data.items.some((zone) => zone.id === current) ? current : '');
    }).catch((requestError) => { if (!controller.signal.aborted) setLookupError(getApiErrorMessage(requestError, 'Không thể tải danh sách khu vực')); });
    return () => controller.abort();
  }, [farmId]);
  const load = useCallback((signal?: AbortSignal) => { setLoading(true); setError(''); return Promise.all([reportService.overview(query, signal), reportService.sensors(query, signal), reportService.alerts(query, signal), reportService.irrigation(query, signal), reportService.automation(query, signal)]).then(([o, s, a, i, automationData]) => { if (signal?.aborted) return; setOverview(o); setSensors(s); setAlerts(a); setIrrigation(i); setAutomation(automationData); setLoadedQuery(query); }).catch((requestError) => { if (!signal?.aborted && (requestError as { code?: string }).code !== 'ERR_CANCELED') setError(getApiErrorMessage(requestError, 'Không thể tải báo cáo')); }).finally(() => { if (!signal?.aborted) setLoading(false); }); }, [query]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);

  const selectPreset = (value: Preset) => {
    setPreset(value);
    setDateConfirmed(false);
    if (value !== 'custom') {
      const range = rangeFor(value);
      setFromDate(dateToYmd(range.from));
      setToDate(dateToYmd(range.to));
    }
  };
  const apply = () => {
    setError('');
    const scopeNames = {
      farmName: farms.find((farm) => farm.id === farmId)?.name ?? (farmId ? 'Trang trại đã chọn' : 'Tất cả trang trại'),
      zoneName: zones.find((zone) => zone.id === zoneId)?.name ?? (zoneId ? 'Khu vực đã chọn' : 'Tất cả khu vực'),
    };
    if (preset === 'custom') {
      if (selectedDates.length === 0) {
        setError('Vui lòng chọn ít nhất 1 ngày trước khi áp dụng và xuất báo cáo');
        return;
      }
      const sorted = [...selectedDates].sort();
      const from = new Date(`${sorted[0]}T00:00:00`);
      const to = new Date(`${sorted[sorted.length - 1]}T23:59:59.999`);
      setAppliedScope(scopeNames);
      setDateConfirmed(true);
      setQuery({ from: from.toISOString(), to: to.toISOString(), dates: sorted.join(','), farmId: farmId || undefined, zoneId: zoneId || undefined });
      return;
    }
    const from = new Date(`${fromDate}T00:00:00`);
    const to = new Date(`${toDate}T23:59:59.999`);
    if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) {
      setError('Vui lòng chọn đầy đủ ngày bắt đầu và kết thúc hợp lệ');
      return;
    }
    if (from > to) {
      setError('Ngày kết thúc phải sau ngày bắt đầu');
      return;
    }
    setAppliedScope(scopeNames);
    setDateConfirmed(true);
    setQuery({ from: from.toISOString(), to: to.toISOString(), farmId: farmId || undefined, zoneId: zoneId || undefined });
  };
  const download = async (type: ReportExportType) => {
    if (!dateConfirmed) { setError('Vui lòng chọn ngày và nhấn "Áp dụng" trước khi xuất báo cáo.'); return; }
    setExporting(type); setError('');
    try { await reportService.download(type, query); }
    catch (requestError) { setError(getApiErrorMessage(requestError, 'Không thể xuất file Excel')); }
    finally { setExporting(''); }
  };
  const canExport = dateConfirmed && !loading && !error && loadedQuery === query && !!overview && !!alerts && !!irrigation && !!automation;
  const exportVisualReport = () => {
    if (!canExport || !overview || !alerts || !irrigation || !automation) return;
    try {
      printVisualReport({ query, ...appliedScope, overview, sensors, alerts, irrigation, automation });
    } catch (printError) {
      setError(printError instanceof Error ? printError.message : 'Không thể mở bản báo cáo. Vui lòng thử lại.');
    }
  };
  const noRangeData = overview && overview.sensorReadingCount === 0 && overview.newAlertCount === 0 && overview.manualCommandCount + overview.automationCommandCount === 0;
  const alertChart = alerts ? [{ name: 'Thông tin', value: alerts.info, fill: '#3b82f6' }, { name: 'Cảnh báo', value: alerts.warning, fill: '#f59e0b' }, { name: 'Nghiêm trọng', value: alerts.critical, fill: '#ef4444' }] : [];
  const commandChart = irrigation ? [{ name: 'Nguồn lệnh', 'Thủ công': irrigation.manualCommands, 'Tự động': irrigation.automationCommands }] : [];

  const appliedPeriodText = query.dates
    ? query.dates.split(',').filter(Boolean).map(formatYmdToDmy).join(', ')
    : fromDate === toDate
      ? formatYmdToDmy(fromDate)
      : `${formatYmdToDmy(fromDate)} – ${formatYmdToDmy(toDate)}`;

  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end"><PageHeader title="Báo cáo và phân tích" description="Tổng hợp dữ liệu vận hành, môi trường, cảnh báo và hệ thống tưới theo khoảng thời gian." eyebrow="Tổng hợp và thống kê" /><div className="flex flex-wrap gap-2"><button disabled={!canExport} onClick={exportVisualReport} className="flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-3.5 text-xs font-bold text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"><Download className="h-4 w-4" />Xuất báo cáo PDF</button><ExportButton label="Cảm biến" disabled={!canExport} loading={exporting === 'sensor-readings'} onClick={() => void download('sensor-readings')} /><ExportButton label="Cảnh báo" disabled={!canExport} loading={exporting === 'alerts'} onClick={() => void download('alerts')} /><ExportButton label="Lệnh tưới" disabled={!canExport} loading={exporting === 'device-commands'} onClick={() => void download('device-commands')} /></div></div>
    {dateConfirmed ? (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-medium text-emerald-900">
        <span className="font-bold text-brand-700">Đang áp dụng:</span>
        <span>{appliedPeriodText}</span>
        <span className="text-emerald-400">•</span>
        <span>{appliedScope.farmName}</span>
        <span className="text-emerald-400">•</span>
        <span>{appliedScope.zoneName}</span>
      </div>
    ) : (
      <p className="text-sm text-slate-500">
        Vui lòng chọn ngày lọc bên dưới và nhấn &quot;Áp dụng&quot; để mở khóa các nút xuất báo cáo PDF / Excel.
      </p>
    )}
    <section className="surface-card space-y-3 p-4 sm:p-5">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
        <select aria-label="Khoảng thời gian báo cáo" value={preset} onChange={(event) => selectPreset(event.target.value as Preset)} className="h-11 rounded-xl border px-3 text-sm">
          <option value="today">Hôm nay</option>
          <option value="7days">7 ngày</option>
          <option value="30days">30 ngày</option>
          <option value="custom">Tùy chỉnh (chọn nhiều ngày)</option>
        </select>
        {preset === 'custom' ? (
          <VnMultiDatePicker
            selectedDates={selectedDates}
            onChange={(nextDates) => { setSelectedDates(nextDates); setDateConfirmed(false); }}
          />
        ) : (
          <>
            <VnDateInput ariaLabel="Từ ngày" value={fromDate} onChange={(val) => { setFromDate(val); setDateConfirmed(false); }} />
            <VnDateInput ariaLabel="Đến ngày" value={toDate} onChange={(val) => { setToDate(val); setDateConfirmed(false); }} />
          </>
        )}
        <select aria-label="Trang trại báo cáo" value={farmId} onChange={(event) => { setFarmId(event.target.value); setZoneId(''); setDateConfirmed(false); }} className="h-11 min-w-0 rounded-xl border px-3 text-sm"><option value="">Tất cả trang trại</option>{farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}</select>
        <select aria-label="Khu vực báo cáo" value={zoneId} disabled={!farmId} onChange={(event) => { setZoneId(event.target.value); setDateConfirmed(false); }} className="h-11 min-w-0 rounded-xl border px-3 text-sm disabled:bg-slate-50"><option value="">Tất cả khu vực</option>{zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}</select>
        <button onClick={apply} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white transition hover:bg-brand-700"><RefreshCw className="h-4 w-4" />Áp dụng</button>
      </div>
      {preset === 'custom' && selectedDates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs font-semibold text-slate-500">Ngày đã chọn ({selectedDates.length}):</span>
          {selectedDates.map((day) => (
            <span key={day} className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-emerald-200">
              {formatYmdToDmy(day)}
              <button type="button" aria-label={`Bỏ ngày ${formatYmdToDmy(day)}`} onClick={() => { setSelectedDates((prev) => prev.filter((d) => d !== day)); setDateConfirmed(false); }} className="rounded p-0.5 hover:bg-emerald-100">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </section>
    {lookupError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{lookupError}</div>}
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}<button onClick={() => void load()} className="ml-3 font-bold underline">Thử lại</button></div>}
    <nav className="flex gap-1 overflow-x-auto border-b" aria-label="Nhóm báo cáo">{([['overview', 'Tổng quan'], ['sensors', 'Cảm biến'], ['alerts', 'Cảnh báo'], ['irrigation', 'Hệ thống tưới']] as const).map(([value, label]) => <button key={value} onClick={() => setTab(value)} className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-bold ${tab === value ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500'}`}>{label}</button>)}</nav>
    {loading ? <Loading /> : !overview || !alerts || !irrigation || !automation ? null : <>
      {noRangeData && <div className="rounded-xl border border-dashed bg-white p-6 text-center text-sm text-slate-500">Không có dữ liệu trong khoảng thời gian đã chọn. Các chỉ số tổng quan hiện tại vẫn được hiển thị.</div>}
      {tab === 'overview' && <Overview overview={overview} sensors={sensors} irrigation={irrigation} alertChart={alertChart} commandChart={commandChart} />}
      {tab === 'sensors' && <SensorSection sensors={sensors} />}
      {tab === 'alerts' && <AlertSection report={alerts} chart={alertChart} />}
      {tab === 'irrigation' && <IrrigationSection irrigation={irrigation} automation={automation} chart={commandChart} />}
    </>}
  </div>;
}

function Overview({ overview, sensors, irrigation, alertChart, commandChart }: { overview: ReportOverview; sensors: SensorReportItem[]; irrigation: IrrigationReport; alertChart: Array<{ name: string; value: number; fill: string }>; commandChart: Array<Record<string, string | number>> }) {
  const cards = [{ label: 'Trang trại', value: overview.farmCount, note: 'Đang hoạt động', icon: Tractor }, { label: 'Khu vực', value: overview.zoneCount, note: `${overview.cropCount} cây trồng`, icon: Map }, { label: 'Thiết bị', value: overview.deviceCount, note: `${overview.deviceOnline} trực tuyến · ${overview.deviceOffline} ngoại tuyến`, icon: Cpu }, { label: 'Cảm biến', value: overview.sensorCount, note: `${formatNumber(overview.sensorReadingCount)} phép đo`, icon: Gauge }, { label: 'Cảnh báo', value: overview.newAlertCount, note: `${overview.activeAlertCount} đang hoạt động`, icon: AlertTriangle }, { label: 'Lệnh tưới', value: overview.manualCommandCount + overview.automationCommandCount, note: `${overview.automationCommandCount} tự động`, icon: Droplets }, { label: 'Quy tắc tự động', value: overview.automationRuleCount, note: `${overview.enabledAutomationRuleCount} đang bật`, icon: Sprout }, { label: 'Tổng mẫu đo', value: overview.sensorReadingCount, note: 'Trong khoảng đã chọn', icon: BarChart3 }];
  return <div className="space-y-6"><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(({ icon: Icon, ...card }) => <article key={card.label} className="surface-card flex justify-between gap-3 p-5"><div><p className="text-sm font-medium text-slate-500">{card.label}</p><p className="mt-2 text-3xl font-bold">{formatNumber(card.value)}</p><p className="mt-2 text-xs text-slate-400">{card.note}</p></div><Icon className="h-5 w-5 text-brand-600" /></article>)}</section><div className="grid gap-6 xl:grid-cols-3"><ChartCard title="Trung bình cảm biến"><ResponsiveContainer width="100%" height={260}><BarChart data={sensors.map((row) => ({ name: sensorLabels[row.sensorType], value: row.average ?? 0 }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis /><Tooltip /><Bar dataKey="value" name="Trung bình" fill="#229d67" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></ChartCard><ChartCard title="Phân bố mức độ cảnh báo"><ResponsiveContainer width="100%" height={260}><BarChart data={alertChart}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="value" name="Sự cố" radius={[6, 6, 0, 0]}>{alertChart.map((row) => <Cell key={row.name} fill={row.fill} />)}</Bar></BarChart></ResponsiveContainer></ChartCard><ChartCard title="Nguồn lệnh tưới"><ResponsiveContainer width="100%" height={260}><BarChart data={commandChart}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Legend /><Bar dataKey="Thủ công" fill="#3b82f6" /><Bar dataKey="Tự động" fill="#8b5cf6" /></BarChart></ResponsiveContainer><p className="text-center text-xs text-slate-400">Tỉ lệ thành công: {irrigation.successRate == null ? '—' : `${formatNumber(irrigation.successRate * 100, 1)}%`}</p></ChartCard></div><p className="text-xs text-slate-400">Thống kê cảnh báo và thời gian xử lý trung bình được tính theo khoảng thời gian đã chọn.</p></div>;
}

function SensorSection({ sensors }: { sensors: SensorReportItem[] }) { return <section className="surface-card overflow-hidden"><div className="border-b p-5"><h2 className="font-bold">Thống kê cảm biến</h2><p className="mt-1 text-xs text-slate-500">Tổng hợp tất cả phép đo của các cảm biến cùng loại trong phạm vi đã chọn.</p></div>{!sensors.length ? <Empty /> : <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left"><thead className="bg-slate-50 text-xs uppercase text-slate-400"><tr>{['Loại cảm biến', 'Số cảm biến', 'Số phép đo', 'Thấp nhất', 'Trung bình', 'Cao nhất', 'Mới nhất', 'Đơn vị'].map((h) => <th key={h} className="px-5 py-3">{h}</th>)}</tr></thead><tbody className="divide-y">{sensors.map((row) => <tr key={row.sensorType}><td className="px-5 py-4 font-bold">{sensorLabels[row.sensorType]}</td><td className="px-5 py-4">{row.sensorCount}</td><td className="px-5 py-4">{formatNumber(row.readingCount)}</td><td className="px-5 py-4">{formatNumber(row.minimum, 2)}</td><td className="px-5 py-4 font-bold text-brand-700">{formatNumber(row.average, 2)}</td><td className="px-5 py-4">{formatNumber(row.maximum, 2)}</td><td className="px-5 py-4"><p>{formatNumber(row.latest?.value, 2)}</p><p className="text-xs text-slate-400">{formatDateTime(row.latest?.recordedAt ?? null)}</p></td><td className="px-5 py-4">{row.unit}</td></tr>)}</tbody></table></div>}</section>; }
function AlertSection({ report, chart }: { report: AlertReport; chart: Array<{ name: string; value: number; fill: string }> }) { const cards = [['Tổng sự cố', report.totalOpened], ['Nghiêm trọng', report.critical], ['Cảnh báo', report.warning], ['Thông tin', report.info], ['Đã xử lý', report.totalResolved], ['Xử lý trung bình', report.averageResolutionMinutes == null ? '—' : `${formatNumber(report.averageResolutionMinutes, 1)} phút`]]; return <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]"><section className="grid gap-3 sm:grid-cols-2">{cards.map(([label, value]) => <article key={String(label)} className="surface-card p-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold">{typeof value === 'number' ? formatNumber(value) : value}</p></article>)}</section><ChartCard title="Mức độ cảnh báo"><ResponsiveContainer width="100%" height={300}><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="value" name="Sự cố" radius={[6, 6, 0, 0]}>{chart.map((row) => <Cell key={row.name} fill={row.fill} />)}</Bar></BarChart></ResponsiveContainer></ChartCard></div>; }
function IrrigationSection({ irrigation, automation, chart }: { irrigation: IrrigationReport; automation: AutomationReport; chart: Array<Record<string, string | number>> }) { return <div className="space-y-6"><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">{[['Tổng lệnh', irrigation.totalCommands], ['Thủ công', irrigation.manualCommands], ['Tự động', irrigation.automationCommands], ['Thành công', irrigation.successfulCommands], ['Thất bại', irrigation.failedCommands], ['Tỉ lệ thành công', irrigation.successRate == null ? '—' : `${formatNumber(irrigation.successRate * 100, 1)}%`]].map(([label, value]) => <article key={String(label)} className="surface-card p-4"><p className="text-xs uppercase text-slate-400">{label}</p><p className="mt-2 text-2xl font-bold">{typeof value === 'number' ? formatNumber(value) : value}</p></article>)}</section><div className="grid gap-6 xl:grid-cols-[.8fr_1.2fr]"><ChartCard title="Thủ công và tự động"><ResponsiveContainer width="100%" height={270}><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Legend /><Bar dataKey="Thủ công" fill="#3b82f6" /><Bar dataKey="Tự động" fill="#8b5cf6" /></BarChart></ResponsiveContainer></ChartCard><section className="surface-card overflow-hidden"><div className="border-b p-5"><h2 className="font-bold">Hoạt động theo quy tắc</h2><p className="text-xs text-slate-500">{automation.enabledRules}/{automation.totalRules} quy tắc đang bật · {automation.rulesWithCommands} quy tắc có lệnh trong kỳ</p></div>{!automation.breakdown.length ? <Empty /> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-400"><tr>{['Quy tắc', 'Khu vực', 'Máy bơm', 'Số lệnh', 'Thành công', 'Thất bại', 'Lệnh cuối'].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead><tbody className="divide-y">{automation.breakdown.map((row) => <tr key={row.ruleId}><td className="px-4 py-3 font-bold">{row.ruleName}</td><td className="px-4 py-3">{row.zone}</td><td className="px-4 py-3"><code>{row.pump}</code></td><td className="px-4 py-3">{row.commandCount}</td><td className="px-4 py-3 text-emerald-700">{row.successfulCommands}</td><td className="px-4 py-3 text-red-600">{row.failedCommands}</td><td className="px-4 py-3 text-xs">{formatDateTime(row.lastCommand?.requestedAt ?? null)}</td></tr>)}</tbody></table></div>}</section></div></div>; }
function ChartCard({ title, children }: { title: string; children: ReactNode }) { return <section className="surface-card min-w-0 p-5"><h2 className="mb-4 font-bold">{title}</h2>{children}</section>; }
function ExportButton({ label, disabled, loading, onClick }: { label: string; disabled?: boolean; loading: boolean; onClick: () => void }) { return <button disabled={disabled || loading} onClick={onClick} className="flex h-10 items-center gap-2 rounded-xl border bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"><Download className="h-4 w-4" />{loading ? 'Đang xuất…' : `Excel ${label}`}</button>; }
function Loading() { return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <div key={index} className="h-28 animate-pulse rounded-2xl bg-slate-100" />)}</div>; }
function Empty() { return <div className="grid min-h-48 place-items-center p-5 text-center text-sm text-slate-500">Không có dữ liệu trong khoảng thời gian đã chọn.</div>; }
