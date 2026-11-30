import type { ReportBundleModel } from '../types/models';

const labels: Record<string, string> = {
  TEMP: 'Nhiệt độ',
  AIR_HUMIDITY: 'Độ ẩm không khí',
  SOIL_MOISTURE: 'Độ ẩm đất',
  LIGHT: 'Ánh sáng',
};

const escapeHtml = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  );

const formatNumber = (value: unknown, digits = 1) => {
  const num = typeof value === 'number' ? value : Number(value);
  if (value == null || value === '' || !Number.isFinite(num)) return '—';
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits }).format(num);
};

const formatDateOnly = (value: string | Date) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(value));

const formatDateTime = (value: string | Date) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value));

interface BarValue {
  label: string;
  value: number | null;
  color: string;
}

function renderBarChart(title: string, rows: BarValue[], unit = ''): string {
  const valid = rows.filter((row) => row.value != null && Number.isFinite(row.value));
  if (!valid.length) return '<div class="empty">Chưa có dữ liệu đo trong khoảng đã chọn.</div>';

  const low = Math.min(0, ...valid.map((row) => row.value!));
  const high = Math.max(0, ...valid.map((row) => row.value!));
  const span = high - low || 1;
  const y = (value: number) => 35 + ((high - value) / span) * 95;
  const baseline = y(0);
  const step = 300 / Math.max(rows.length, 1);

  const bars = rows
    .map((row, index) => {
      const x = 45 + index * step;
      const valueY = row.value != null && Number.isFinite(row.value) ? y(row.value) : null;
      const bar =
        valueY == null
          ? ''
          : `<rect x="${x}" y="${Math.min(valueY, baseline)}" width="${Math.min(48, step - 14)}" height="${Math.abs(baseline - valueY)}" rx="3" fill="${row.color}"/>`;
      return `${bar}<text x="${x + 24}" y="${valueY == null ? 80 : row.value! < 0 ? valueY + 15 : valueY - 8}" text-anchor="middle" class="value">${formatNumber(row.value)}${escapeHtml(unit ? ` ${unit}` : '')}</text><text x="${x + 24}" y="165" text-anchor="middle">${escapeHtml(row.label)}</text>`;
    })
    .join('');

  return `<svg viewBox="0 0 380 182" role="img" aria-label="${escapeHtml(title)}"><line x1="25" x2="370" y1="${baseline}" y2="${baseline}" stroke="#dbe5e0"/>${bars}</svg>`;
}

const renderMetric = (label: string, value: unknown, note: string) =>
  `<div class="metric"><span>${escapeHtml(label)}</span><strong>${formatNumber(value, 0)}</strong><small>${escapeHtml(note)}</small></div>`;

export function buildMobilePdfReportHtml(params: {
  bundle: ReportBundleModel;
  from: Date;
  to: Date;
  farmName?: string;
  zoneName?: string;
}): string {
  const { bundle, from, to, farmName = 'Tất cả trang trại', zoneName = 'Tất cả khu vực' } = params;
  const o = bundle.overview ?? {};
  const i = bundle.irrigation ?? {};
  const a = bundle.alerts ?? {};
  const auto = (bundle.automation ?? {}) as Record<string, unknown>;
  const breakdown = Array.isArray(auto.breakdown)
    ? (auto.breakdown as Array<Record<string, unknown>>)
    : [];
  const sensors = bundle.sensors ?? [];
  const generatedAt = new Date();

  const sensorCards = sensors
    .map((sensor) => {
      const sensorType = String(sensor.sensorType ?? '');
      const title = labels[sensorType] ?? sensorType;
      const unit = String(sensor.unit ?? '');
      const latest = sensor.latest as { value?: number } | null | undefined;
      const bars: BarValue[] = [
        { label: 'Thấp nhất', value: sensor.minimum != null ? Number(sensor.minimum) : null, color: '#93c5fd' },
        { label: 'Trung bình', value: sensor.average != null ? Number(sensor.average) : null, color: '#16a36b' },
        { label: 'Cao nhất', value: sensor.maximum != null ? Number(sensor.maximum) : null, color: '#f6b34f' },
      ];
      return `<article class="panel"><div class="panel-head"><h3>${escapeHtml(title)}</h3><span>${formatNumber(sensor.readingCount, 0)} phép đo · ${escapeHtml(unit)}</span></div>${renderBarChart(title, bars, unit)}<p class="caption">Mới nhất: <b>${formatNumber(latest?.value)} ${escapeHtml(unit)}</b></p></article>`;
    })
    .join('');

  const ruleRows = breakdown
    .map(
      (row) =>
        `<tr><td>${escapeHtml(row.ruleName)}</td><td>${escapeHtml(row.zone)}</td><td>${formatNumber(row.commandCount, 0)}</td><td>${formatNumber(row.successfulCommands, 0)}</td><td>${formatNumber(row.failedCommands, 0)}</td></tr>`,
    )
    .join('');

  const successRate = typeof i.successRate === 'number' ? `${formatNumber(i.successRate * 100)}%` : '—';

  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><style>
    @page{size:A4;margin:0}
    *{box-sizing:border-box}
    body{margin:0;background:#ffffff;color:#163b30;font:12px Arial,Helvetica,sans-serif;line-height:1.45;-webkit-print-color-adjust:exact}
    h1,h2,h3,p{margin:0}
    h1{font-size:23px;line-height:1.2}
    h2{font-size:15px;margin-bottom:8px}
    h3{font-size:13px}
    svg{display:block;width:100%;height:42mm}
    svg text{font:11px Arial,sans-serif;fill:#52665e}
    svg .value{font-weight:700;fill:#163b30}
    .sheet{padding:12mm 13mm 10mm;height:296mm;max-height:296mm;overflow:hidden;display:flex;flex-direction:column;page-break-after:always}
    .sheet:last-child{page-break-after:auto}
    .heading{border-bottom:3px solid #19a36c;padding-bottom:11px;margin-bottom:14px}
    .brand{color:#17835b;font-weight:bold;letter-spacing:2px;font-size:11px;margin-bottom:5px}
    .scope{margin-top:6px;color:#52665e;font-size:11px}
    .scope b{color:#163b30}
    .section{margin-top:15px}
    .metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
    .metric{padding:11px 13px;background:#f2f8f4;border:1px solid #e0ece4;border-radius:10px}
    .metric span,.metric small{display:block;color:#52665e}
    .metric strong{font-size:24px;display:block;line-height:1.3;margin:3px 0}
    .metric small{font-size:10.5px}
    .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    .panel{border:1px solid #e0e9e3;border-radius:10px;padding:11px 12px}
    .panel-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
    .panel-head span,.caption{font-size:10.5px;color:#52665e}
    .caption{margin-top:4px}
    .empty{padding:30px 12px;text-align:center;color:#6a7d73}
    table{width:100%;border-collapse:collapse;font-size:12px}
    th{text-align:left;background:#f0f7f3}
    td,th{padding:8px;border-bottom:1px solid #e0e9e3}
    .sheet-end{margin-top:auto;padding-top:10px}
    .footer{padding-top:10px;border-top:1px solid #e0e9e3;color:#718176;font-size:10px;display:flex;justify-content:space-between;align-items:center}
    .muted{color:#6a7d73;font-size:10.5px;margin-bottom:8px}
  </style></head><body>
    <section class="sheet">
      <header class="heading">
        <p class="brand">SMART AGRICULTURE</p>
        <h1>Báo cáo tổng hợp nông nghiệp</h1>
        <p class="scope">Kỳ báo cáo: <b>${escapeHtml(formatDateOnly(from))} – ${escapeHtml(formatDateOnly(to))}</b><br>Phạm vi: <b>${escapeHtml(farmName)}</b> · ${escapeHtml(zoneName)}<br>Ngày xuất: ${escapeHtml(formatDateTime(generatedAt))}</p>
      </header>
      <h2>Tổng quan hệ thống</h2>
      <p class="muted">Thống kê tổng hợp tài nguyên, trạng thái thiết bị và hoạt động tưới trong kỳ báo cáo.</p>
      <div class="metrics">
        ${renderMetric('Trang trại / Khu vực', o.farmCount, `${o.zoneCount ?? 0} khu vực · ${o.cropCount ?? 0} cây trồng`)}
        ${renderMetric('Thiết bị', o.deviceCount, `${o.deviceOnline ?? 0} trực tuyến · ${o.deviceOffline ?? 0} ngoại tuyến`)}
        ${renderMetric('Cảm biến', o.sensorCount, `${formatNumber(o.sensorReadingCount, 0)} phép đo trong kỳ`)}
        ${renderMetric('Cảnh báo mới trong kỳ', o.newAlertCount, `${o.activeAlertCount ?? 0} cảnh báo đang mở`)}
        ${renderMetric('Lệnh tưới trong kỳ', i.totalCommands, `${i.manualCommands ?? 0} thủ công · ${i.automationCommands ?? 0} tự động`)}
        ${renderMetric('Quy tắc tự động', auto.totalRules, `${auto.enabledRules ?? 0} đang bật`)}
      </div>
      <section class="section">
        <h2>Chỉ số môi trường trong kỳ</h2>
        <p class="muted">Giá trị thấp nhất, trung bình và cao nhất ghi nhận được theo từng loại cảm biến.</p>
        <div class="grid">${sensorCards || '<div class="empty">Không có dữ liệu cảm biến trong khoảng đã chọn.</div>'}</div>
      </section>
      <div class="sheet-end"><footer class="footer"><span>Smart Agriculture · Báo cáo tổng quan và môi trường.</span><span>Trang 1 / 2</span></footer></div>
    </section>
    <section class="sheet">
      <header class="heading">
        <p class="brand">SMART AGRICULTURE</p>
        <h1>Cảnh báo và hoạt động tưới</h1>
        <p class="scope"><b>${escapeHtml(farmName)}</b> · ${escapeHtml(zoneName)} · Kỳ báo cáo: ${escapeHtml(formatDateOnly(from))} – ${escapeHtml(formatDateOnly(to))}</p>
      </header>
      <div class="grid">
        <article class="panel"><h3>Mức độ cảnh báo phát sinh</h3>${renderBarChart('Mức độ cảnh báo', [{ label: 'Thông tin', value: Number(a.info ?? 0), color: '#60a5fa' }, { label: 'Cảnh báo', value: Number(a.warning ?? 0), color: '#f6b34f' }, { label: 'Nghiêm trọng', value: Number(a.critical ?? 0), color: '#ef7070' }])}<p class="caption">${formatNumber(a.totalOpened, 0)} phát sinh · ${formatNumber(a.totalResolved, 0)} đã xử lý · Xử lý trung bình: ${formatNumber(a.averageResolutionMinutes)} phút</p></article>
        <article class="panel"><h3>Nguồn lệnh tưới</h3>${renderBarChart('Nguồn lệnh tưới', [{ label: 'Thủ công', value: Number(i.manualCommands ?? 0), color: '#60a5fa' }, { label: 'Tự động', value: Number(i.automationCommands ?? 0), color: '#a78bfa' }])}<p class="caption">Tổng ${formatNumber(i.totalCommands, 0)} lệnh trong kỳ</p></article>
        <article class="panel"><h3>Kết quả xử lý lệnh</h3>${renderBarChart('Kết quả xử lý lệnh', [{ label: 'Thành công', value: Number(i.successfulCommands ?? 0), color: '#16a36b' }, { label: 'Thất bại', value: Number(i.failedCommands ?? 0), color: '#ef7070' }, { label: 'Đang chờ', value: Number(i.pendingCommands ?? 0), color: '#f6b34f' }])}<p class="caption">Tỉ lệ thành công: ${successRate}</p></article>
        <article class="panel"><h3>Tóm tắt tự động hóa</h3><div class="metric"><strong>${formatNumber(auto.automaticCommands, 0)}</strong><span>Lệnh tự động trong kỳ</span></div><p class="caption">${formatNumber(auto.rulesWithCommands, 0)} quy tắc có lệnh · ${formatNumber(auto.rulesWithoutCommands, 0)} quy tắc chưa có lệnh</p><p class="caption">${formatNumber(auto.enabledRules, 0)} / ${formatNumber(auto.totalRules, 0)} quy tắc đang bật</p></article>
      </div>
      <section class="section">
        <h2>Hoạt động theo quy tắc</h2>
        ${ruleRows ? `<table><thead><tr><th>Quy tắc</th><th>Khu vực</th><th>Số lệnh</th><th>Thành công</th><th>Thất bại</th></tr></thead><tbody>${ruleRows}</tbody></table>` : '<p class="empty">Không có quy tắc trong phạm vi báo cáo.</p>'}
      </section>
      <div class="sheet-end"><footer class="footer"><span>Smart Agriculture · Báo cáo cảnh báo và hoạt động tưới.</span><span>Trang 2 / 2</span></footer></div>
    </section>
  </body></html>`;
}
