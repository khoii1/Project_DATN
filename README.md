# Hệ thống Nông nghiệp Thông minh IoT (Smart Agriculture)

Đồ án tốt nghiệp xây dựng hệ thống giám sát môi trường và điều khiển tưới tiêu tự động ứng dụng IoT, kết nối đồng bộ từ mạch phần cứng ESP32 lên máy chủ đám mây, giao diện web và ứng dụng di động.

- Website triển khai: https://nongnghiepthongminh.me

---

## 1. Cấu trúc thư mục

```text
Project_datn/
├── backend/     # RESTful API (Node.js, Express, TypeScript, Prisma ORM)
├── frontend/    # Giao diện quản trị Web (React, TypeScript, Vite, Tailwind CSS)
├── mobile/      # Ứng dụng di động (React Native, Expo Go)
└── firmware/    # Mã nguồn nhúng cho vi điều khiển ESP32
```

---

## 2. Công nghệ và hạ tầng triển khai

| Thành phần | Công nghệ / Dịch vụ |
| --- | --- |
| Vi điều khiển & Cảm biến | ESP32 DevKit V1 (C/C++, Arduino Framework), DHT22, BH1750, cảm biến độ ẩm đất, Relay máy bơm |
| Giao tiếp IoT | MQTT qua TLS (cổng `8883`) sử dụng EMQX Cloud Serverless |
| Backend API | Node.js 22, Express, TypeScript, Prisma ORM, JWT, Zod — triển khai trên Azure App Service |
| Cơ sở dữ liệu | Microsoft SQL Server (Azure SQL Database) |
| Website | React 19, TypeScript, Vite, Tailwind CSS, Recharts — triển khai trên Vercel |
| Ứng dụng di động | React Native, Expo Go (TypeScript) |

---

## 3. Các chức năng chính

- **Quản lý tài khoản và phân quyền:** Đăng nhập, đăng ký tài khoản, quên mật khẩu và đặt lại mật khẩu có xác thực mã OTP 6 chữ số gửi qua email. Phân quyền theo 3 vai trò: Quản trị viên (`ADMIN`), Chủ trang trại (`FARM_OWNER`) và Nhân viên (`STAFF`).
- **Giám sát cảm biến theo thời gian thực:** Thu thập dữ liệu nhiệt độ, độ ẩm không khí, cường độ ánh sáng và độ ẩm đất từ ESP32 theo chu kỳ 5 giây; hiển thị biểu đồ lịch sử theo nhiều mốc thời gian cùng thống kê giá trị thấp nhất, trung bình và cao nhất.
- **Điều khiển tưới thủ công và tự động:**
  - Tự động bật máy bơm khi độ ẩm đất thấp hơn ngưỡng cài đặt và tự tắt khi đạt ngưỡng mong muốn.
  - Cho phép bật/tắt máy bơm trực tiếp từ Website hoặc ứng dụng di động qua MQTT có phản hồi trạng thái (`ACK`) và cơ chế tự ngắt an toàn.
- **Cảnh báo vượt ngưỡng:** Tự động ghi nhận cảnh báo theo mức độ (Thông tin, Cảnh báo, Nghiêm trọng), hỗ trợ xác nhận và đóng cảnh báo.
- **Quản lý nông trại và xuất báo cáo:** Quản lý trang trại, khu vực, cây trồng, thiết bị, người dùng, nhật ký hoạt động; hỗ trợ xuất báo cáo trực quan dạng PDF và bảng dữ liệu CSV (UTF-8).

---

## 4. Sơ đồ kết nối chân phần cứng ESP32

| Linh kiện | Chân ESP32 | Ghi chú |
| --- | --- | --- |
| DHT22 (Nhiệt độ & Độ ẩm không khí) | `GPIO 4` | Nguồn 3.3V |
| BH1750 (Cường độ ánh sáng - I2C) | `SDA: GPIO 21`, `SCL: GPIO 22` | Địa chỉ I2C `0x23` |
| Cảm biến độ ẩm đất (Analog) | `GPIO 34` (`AO`) | Đọc ADC 12-bit |
| Module Relay điều khiển máy bơm | `GPIO 26` | Điều khiển bật/tắt bơm |

---

## 5. Hướng dẫn cài đặt và chạy ở máy cá nhân

### Yêu cầu môi trường
- Node.js phiên bản 20 trở lên
- Microsoft SQL Server (local hoặc Azure SQL Database)

### Chạy Backend
```powershell
cd backend
cp .env.example .env
# Điền thông tin DATABASE_URL (SQL Server), MQTT và JWT_SECRET vào file .env
npm install
npx prisma db push
npm run dev
```

### Chạy Website (Frontend)
```powershell
cd frontend
cp .env.example .env
# Cấu hình VITE_API_BASE_URL trỏ về địa chỉ Backend
npm install
npm run dev
```

### Chạy Ứng dụng di động (Expo Go)
```powershell
cd mobile
npm install
npx expo start
```
Hoặc chạy trực tiếp file `start-mobile.bat` ở thư mục gốc, sau đó dùng ứng dụng **Expo Go** trên Android/iOS để quét mã QR.
