import type { Actuator, DeviceCommand, DeviceCommandType } from "../types/actuator";

export function manualCommandBody(command: DeviceCommandType) {
  return { command };
}

export function formatFailureReason(reason: string | null | undefined): string {
  if (!reason) return "";
  if (reason.includes("PUMP_COMMANDS_DISABLED")) return "Chức năng điều khiển máy bơm hiện đang tạm khóa";
  if (reason.includes("ACK_TIMEOUT")) return "Thiết bị chưa kịp phản hồi";
  if (reason.includes("SUPERSEDED_BY_OFF")) return "Đã dừng theo lệnh tắt mới hơn";
  if (reason.includes("DEVICE_REPORTED_OFF")) return "Thiết bị xác nhận đã tắt an toàn";
  if (reason.includes("BACKEND_RESTARTED_NO_REPLAY")) return "Phiên điều khiển trước đã kết thúc";
  if (reason.includes("BROKER_DISCONNECTED") || reason.includes("BROKER_UNAVAILABLE")) return "Kết nối truyền tín hiệu tạm gián đoạn";
  if (reason.includes("DEVICE_OFFLINE")) return "Thiết bị hiện đang ngoại tuyến";
  return reason;
}

export function isBenignFailureReason(reason: string | null | undefined): boolean {
  if (!reason) return false;
  return (
    reason.includes("SUPERSEDED_BY_OFF") ||
    reason.includes("BACKEND_RESTARTED_NO_REPLAY") ||
    reason.includes("DEVICE_REPORTED_OFF")
  );
}

export function visibleCommandNotice(actuator: Actuator): string {
  const cmd = actuator.latestCommand;
  if (!cmd) return "";
  if (cmd.status === "PENDING") return "Đang gửi lệnh và chờ thiết bị xác nhận...";
  if (cmd.status === "FAILED") {
    if (isBenignFailureReason(cmd.failureReason) && actuator.currentState !== "UNKNOWN") return "";
    const detail = formatFailureReason(cmd.failureReason);
    return detail ? `Chưa thực hiện được: ${detail}` : "Không thể thực hiện lệnh điều khiển";
  }
  return "";
}

export function manualCommandFeedback(command: Pick<DeviceCommand, "status" | "command" | "failureReason">) {
  if (command.status === "PENDING") return "Đã gửi lệnh điều khiển, đang chờ thiết bị xác nhận...";
  if (command.status === "FAILED") {
    if (command.failureReason?.includes("ACK_TIMEOUT")) return "Thiết bị chưa kịp phản hồi. Vui lòng kiểm tra nguồn điện và kết nối mạng của thiết bị.";
    if (command.failureReason?.includes("PUMP_COMMANDS_DISABLED")) return "Thiết bị từ chối yêu cầu do chức năng điều khiển máy bơm đang tạm khóa.";
    const detail = formatFailureReason(command.failureReason);
    return `Chưa thể thực hiện yêu cầu${detail ? `: ${detail}` : "."}`;
  }
  return command.command === "TURN_ON"
    ? "Đã bật máy bơm thành công. Bạn có thể nhấn Tắt bất cứ lúc nào để dừng tưới."
    : "Đã tắt máy bơm an toàn.";
}

export function pumpPresentation(actuator: Actuator) {
  const state = actuator.device.connectionStatus === "ONLINE" ? actuator.currentState : "UNKNOWN";
  const pending = actuator.latestCommand?.status === "PENDING";
  const available = actuator.controlEnabled === true && actuator.status === "ACTIVE"
    && actuator.device.status === "ACTIVE" && actuator.device.zone.status === "ACTIVE"
    && actuator.device.zone.farm.status === "ACTIVE";
  return {
    state, pending, available,
    canOn: available && actuator.canControl && state === "OFF" && !pending,
    // Disable OFF when confirmed OFF (unless cancelling a pending ON); still allow emergency OFF on UNKNOWN.
    canOff: available && actuator.canControl && (state !== "OFF" || (pending && actuator.latestCommand?.command === "TURN_ON")) && !(pending && actuator.latestCommand?.command === "TURN_OFF"),
  };
}
