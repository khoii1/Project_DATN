import ExcelJS from 'exceljs';
import { type UserRole } from "../types/domain-enums";
import { reportRepository, type ReportScope } from '../repositories/report.repository';
import type { AlertReportQuery, ReportExportQuery, ReportQuery, SensorReportQuery } from '../validators/report.schema';
import { AppError } from '../utils/app-error';
import { prisma } from '../config/database';
import { activityLogService } from './activity-log.service';

interface Actor { id: string; role: UserRole }
const MAX_EXPORT_ROWS = 100_000;

async function scope(query: ReportQuery, actor: Actor): Promise<ReportScope> {
  const farmIds = await reportRepository.accessibleFarmIds(actor);
  if (query.farmId && !farmIds.includes(query.farmId)) throw new AppError(404, 'Không tìm thấy trang trại');
  if (query.zoneId) {
    const zone = await prisma.zone.findFirst({ where: { id: query.zoneId, farmId: { in: farmIds }, ...(query.farmId ? { farmId: query.farmId } : {}) }, select: { id: true } });
    if (!zone) throw new AppError(404, 'Không tìm thấy khu vực');
  }
  return { farmIds, farmId: query.farmId, zoneId: query.zoneId, from: query.from, to: query.to, dates: query.dates };
}

const sensorTypeLabels: Record<string, string> = {
  TEMP: 'Nhiệt độ',
  AIR_HUMIDITY: 'Độ ẩm không khí',
  SOIL_MOISTURE: 'Độ ẩm đất',
  LIGHT: 'Ánh sáng',
};

const sourceLabels: Record<string, string> = {
  MQTT: 'Thiết bị thực (MQTT)',
  SIMULATOR: 'Mô phỏng (SIMULATOR)',
  MANUAL: 'Thủ công',
  AUTOMATION: 'Tự động',
};

const statusLabels: Record<string, string> = {
  SUCCESS: 'Thành công',
  FAILED: 'Thất bại',
  PENDING: 'Đang xử lý',
  OPEN: 'Đang mở',
  ACKNOWLEDGED: 'Đã xác nhận',
  RESOLVED: 'Đã xử lý',
};

const severityLabels: Record<string, string> = {
  INFO: 'Thông tin',
  WARNING: 'Cảnh báo',
  CRITICAL: 'Nghiêm trọng',
};

function formatVnDate(value: Date | string | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

interface ExcelColumnSpec {
  header: string;
  align?: 'left' | 'center' | 'right';
  minWidth?: number;
  maxWidth?: number;
  badge?: boolean;
}

function sanitizeCell(value: unknown): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  let text = value instanceof Date ? formatVnDate(value) : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return text;
}

function badgeStyleFor(text: string): { fill: string; font: string } | null {
  switch (text) {
    case 'Nghiêm trọng':
    case 'Thất bại':
      return { fill: 'FFFEE2E2', font: 'FFB91C1C' };
    case 'Cảnh báo':
    case 'Đang mở':
    case 'Đang xử lý':
      return { fill: 'FFFEF3C7', font: 'FFB45309' };
    case 'Thành công':
    case 'Đã xử lý':
      return { fill: 'FFDCFCE7', font: 'FF15803D' };
    case 'Đã xác nhận':
    case 'Thông tin':
    case 'Bật máy bơm':
      return { fill: 'FFDBEAFE', font: 'FF1D4ED8' };
    default:
      return null;
  }
}

function formatYmdToVn(ymd: string): string {
  const [y, m, d] = ymd.split('-');
  return d && m && y ? `${d}/${m}/${y}` : ymd;
}

function formatDateOnlyVn(date: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

function buildPeriodLabel(scope: ReportScope): string {
  if (scope.dates && scope.dates.length > 0) {
    const shown = scope.dates.slice(0, 8).map(formatYmdToVn).join(', ');
    const extra = scope.dates.length > 8 ? ` (+${scope.dates.length - 8} ngày)` : '';
    return `Các ngày đã chọn: ${shown}${extra}`;
  }
  const fromStr = formatDateOnlyVn(scope.from);
  const toStr = formatDateOnlyVn(scope.to);
  return fromStr === toStr ? `Ngày: ${fromStr}` : `Từ ${fromStr} đến ${toStr}`;
}

async function buildExcel(
  sheetName: string,
  title: string,
  periodLabel: string,
  columns: ExcelColumnSpec[],
  rows: unknown[][],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Smart Agriculture IoT';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetName);

  const colCount = columns.length;
  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };

  // Dòng 1: Banner tiêu đề báo cáo
  sheet.mergeCells(1, 1, 1, colCount);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF166534' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(1).height = 30;

  // Dòng 2: Thông tin kỳ báo cáo, ngày xuất & tổng số bản ghi
  sheet.mergeCells(2, 1, 2, colCount);
  const metaCell = sheet.getCell(2, 1);
  metaCell.value = `${periodLabel}  •  Ngày xuất: ${formatVnDate(new Date())} (GMT+7)  •  Tổng số bản ghi: ${rows.length.toLocaleString('vi-VN')}`;
  metaCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF065F46' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(2).height = 22;

  // Dòng 3: Khoảng trống nhẹ
  sheet.getRow(3).height = 8;

  // Dòng 4: Tiêu đề các cột (tô màu xanh lá + chữ trắng đậm)
  const headerRow = sheet.getRow(4);
  headerRow.height = 26;
  const maxLengths = columns.map((col) => col.header.length);
  columns.forEach((col, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = col.header;
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF14532D' } },
      left: { style: 'thin', color: { argb: 'FFBBF7D0' } },
      bottom: { style: 'medium', color: { argb: 'FF14532D' } },
      right: { style: 'thin', color: { argb: 'FFBBF7D0' } },
    };
  });

  // Dữ liệu từ dòng 5 trở đi (kẻ khung + màu xen kẽ + nhấn màu trạng thái)
  rows.forEach((rawRow, rowIdx) => {
    const excelRow = sheet.getRow(5 + rowIdx);
    excelRow.height = 21;
    const zebraFill = rowIdx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
    rawRow.forEach((rawValue, colIdx) => {
      const col = columns[colIdx];
      const cell = excelRow.getCell(colIdx + 1);
      const value = sanitizeCell(rawValue);
      cell.value = value;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraFill } };
      cell.alignment = { vertical: 'middle', horizontal: col.align ?? 'left' };
      cell.border = thinBorder;

      if (col.badge && typeof value === 'string') {
        const style = badgeStyleFor(value);
        if (style) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: style.fill } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: style.font } };
        }
      }

      const len = String(value).length;
      if (len > maxLengths[colIdx]) maxLengths[colIdx] = len;
    });
  });

  // Tự động căn độ rộng từng cột (chừa khoảng cho nút lọc AutoFilter để không che chữ tiêu đề)
  columns.forEach((col, index) => {
    const minW = col.minWidth ?? 14;
    const maxW = col.maxWidth ?? 46;
    sheet.getColumn(index + 1).width = Math.min(maxW, Math.max(minW, maxLengths[index] + 7));
  });

  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: colCount } };

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

function ensureLimit(rows: unknown[]) {
  if (rows.length > MAX_EXPORT_ROWS) throw new AppError(413, 'Khoảng dữ liệu quá lớn, vui lòng thu hẹp bộ lọc');
}

export const reportService = {
  async overview(query: ReportQuery, actor: Actor) { return reportRepository.overview(await scope(query, actor)); },
  async sensors(query: SensorReportQuery, actor: Actor) { return reportRepository.sensors(await scope(query, actor), query.sensorType); },
  async alerts(query: AlertReportQuery, actor: Actor) { return reportRepository.alerts(await scope(query, actor), query.severity); },
  async irrigation(query: ReportQuery, actor: Actor) { return reportRepository.irrigation(await scope(query, actor)); },
  async automation(query: ReportQuery, actor: Actor) { return reportRepository.automation(await scope(query, actor)); },
  async export(query: ReportExportQuery, actor: Actor) {
    const reportScope = await scope(query, actor);
    const periodLabel = buildPeriodLabel(reportScope);
    let content: Buffer;
    if (query.type === 'sensor-readings') {
      const takeLimit = query.limit ?? 500;
      const rows = await reportRepository.exportSensorReadings(reportScope, takeLimit);
      content = await buildExcel(
        'DuLieuCamBien',
        'BÁO CÁO DỮ LIỆU CẢM BIẾN — HỆ THỐNG NÔNG NGHIỆP THÔNG MINH',
        periodLabel,
        [
          { header: 'Thời gian đo (GMT+7)', align: 'center', minWidth: 22 },
          { header: 'Trang trại', minWidth: 16 },
          { header: 'Khu vực', minWidth: 14 },
          { header: 'Thiết bị', minWidth: 18 },
          { header: 'Mã cảm biến', align: 'center', minWidth: 14 },
          { header: 'Tên cảm biến', minWidth: 20 },
          { header: 'Loại cảm biến', minWidth: 18 },
          { header: 'Giá trị', align: 'right', minWidth: 11 },
          { header: 'Đơn vị', align: 'center', minWidth: 10 },
          { header: 'Nguồn dữ liệu', align: 'center', minWidth: 20 },
          { header: 'Thời gian lưu', align: 'center', minWidth: 22 },
        ],
        rows.map((r) => [r.recordedAt, r.sensor.device.zone.farm.name, r.sensor.device.zone.name, r.sensor.device.name, r.sensor.sensorCode, r.sensor.name, sensorTypeLabels[r.sensor.type] ?? r.sensor.type, r.value, ({ TEMP: '°C', AIR_HUMIDITY: '%', SOIL_MOISTURE: '%', LIGHT: 'lux' } as const)[r.sensor.type], sourceLabels[r.source] ?? r.source, r.receivedAt]),
      );
    } else if (query.type === 'alerts') {
      const rows = await reportRepository.exportAlerts(reportScope, MAX_EXPORT_ROWS + 1); ensureLimit(rows);
      content = await buildExcel(
        'CanhBao',
        'BÁO CÁO CẢNH BÁO MÔI TRƯỜNG — HỆ THỐNG NÔNG NGHIỆP THÔNG MINH',
        periodLabel,
        [
          { header: 'Thời gian phát hiện', align: 'center', minWidth: 22 },
          { header: 'Thời gian xử lý', align: 'center', minWidth: 22 },
          { header: 'Trang trại', minWidth: 16 },
          { header: 'Khu vực', minWidth: 14 },
          { header: 'Thiết bị', minWidth: 18 },
          { header: 'Mã cảm biến', align: 'center', minWidth: 14 },
          { header: 'Quy tắc cảnh báo', minWidth: 22 },
          { header: 'Mức độ', align: 'center', minWidth: 15, badge: true },
          { header: 'Trạng thái', align: 'center', minWidth: 15, badge: true },
          { header: 'Giá trị kích hoạt', align: 'right', minWidth: 16 },
          { header: 'Giá trị cuối', align: 'right', minWidth: 13 },
          { header: 'Ngưỡng cảnh báo', align: 'right', minWidth: 16 },
          { header: 'Ngưỡng phục hồi', align: 'right', minWidth: 16 },
          { header: 'Ghi chú xử lý', minWidth: 22 },
          { header: 'Người xác nhận', minWidth: 18 },
          { header: 'Người xử lý', minWidth: 18 },
        ],
        rows.map((r) => [r.openedAt, r.resolvedAt, r.sensor.device.zone.farm.name, r.sensor.device.zone.name, r.sensor.device.name, r.sensor.sensorCode, r.alertRule.name, severityLabels[r.severitySnapshot] ?? r.severitySnapshot, statusLabels[r.status] ?? r.status, r.triggerValue, r.lastValue, r.thresholdSnapshot, r.recoverySnapshot, r.resolutionReason, r.acknowledgedBy?.fullName, r.resolvedBy?.fullName]),
      );
    } else if (query.type === 'device-commands') {
      const rows = await reportRepository.exportCommands(reportScope, MAX_EXPORT_ROWS + 1); ensureLimit(rows);
      content = await buildExcel(
        'LenhTuoi',
        'BÁO CÁO LỊCH SỬ LỆNH ĐIỀU KHIỂN TƯỚI — HỆ THỐNG NÔNG NGHIỆP THÔNG MINH',
        periodLabel,
        [
          { header: 'Thời gian gửi lệnh', align: 'center', minWidth: 22 },
          { header: 'Thời gian hoàn tất', align: 'center', minWidth: 22 },
          { header: 'Trang trại', minWidth: 16 },
          { header: 'Khu vực', minWidth: 14 },
          { header: 'Thiết bị', minWidth: 18 },
          { header: 'Mã máy bơm', align: 'center', minWidth: 14 },
          { header: 'Lệnh điều khiển', align: 'center', minWidth: 16, badge: true },
          { header: 'Nguồn lệnh', align: 'center', minWidth: 14 },
          { header: 'Trạng thái', align: 'center', minWidth: 15, badge: true },
          { header: 'Người thao tác', minWidth: 18 },
          { header: 'Quy tắc tự động', minWidth: 20 },
          { header: 'Chi tiết lỗi', minWidth: 22 },
          { header: 'Mã đối chiếu', minWidth: 24 },
        ],
        rows.map((r) => [r.requestedAt, r.completedAt, r.actuator.device.zone.farm.name, r.actuator.device.zone.name, r.actuator.device.name, r.actuator.actuatorCode, r.command === 'TURN_ON' ? 'Bật máy bơm' : 'Tắt máy bơm', sourceLabels[r.source] ?? r.source, statusLabels[r.status] ?? r.status, r.requestedBy?.fullName, r.automationRule?.name, r.failureReason, r.correlationId]),
      );
    } else {
      const rows = await activityLogService.exportRows({ farmId: query.farmId, from: query.from, to: query.to }, actor); ensureLimit(rows);
      content = await buildExcel(
        'NhatKyHoatDong',
        'BÁO CÁO NHẬT KÝ HOẠT ĐỘNG — HỆ THỐNG NÔNG NGHIỆP THÔNG MINH',
        periodLabel,
        [
          { header: 'Thời gian', align: 'center', minWidth: 22 },
          { header: 'Người dùng', minWidth: 18 },
          { header: 'Vai trò', align: 'center', minWidth: 14 },
          { header: 'Hành động', minWidth: 20 },
          { header: 'Loại đối tượng', align: 'center', minWidth: 16 },
          { header: 'Mã đối tượng', minWidth: 20 },
          { header: 'Trang trại', minWidth: 16 },
          { header: 'Mô tả chi tiết', minWidth: 32, maxWidth: 50 },
          { header: 'Địa chỉ IP', align: 'center', minWidth: 16 },
        ],
        rows.map((r) => [r.createdAt, r.user?.fullName, r.user?.role, r.action, r.entityType, r.entityId, r.farm?.name, r.description, r.ipAddress]),
      );
    }
    return { content, filename: `smart-agriculture-${query.type}-${new Date().toISOString().slice(0, 10)}.xlsx` };
  },
};
