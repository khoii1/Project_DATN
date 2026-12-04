# Hướng dẫn chuyển Backend lên Microsoft Azure for Students (Chạy 24/7, RAM 1.75 GB)

Hệ thống vẫn giữ nguyên **Vercel (Frontend)**, **Supabase (Database)** và **EMQX Cloud (MQTT)** — chỉ chuyển phần **Backend** từ Render Free sang **Azure App Service** để:
- Chạy **24/7 không bị ngủ sau 15 phút** (`Always On`).
- **RAM 1.75 GB** (gấp 3,5 lần Render Free `512 MB`), không lo báo lỗi tràn bộ nhớ.
- Miễn phí từ gói **\$100 tín dụng Azure for Students** (không cần thẻ Visa/Mastercard).

---

## Bước 1: Kích hoạt gói Azure for Students (3 phút)
1. Truy cập **https://azure.microsoft.com/en-us/free/students/** $\rightarrow$ bấm **Start free**.
2. Đăng nhập bằng tài khoản Microsoft (hoặc tạo mới bằng Gmail).
3. Xác minh sinh viên bằng **email `.edu.vn`** của trường (hoặc liên kết qua **GitHub Student Developer Pack** nếu trường không cấp email `.edu.vn`).
4. Sau khi xác minh xong, bạn sẽ nhận ngay **\$100 credit miễn phí** trong tài khoản Azure Portal (**https://portal.azure.com**).

---

## Bước 2: Tạo Azure App Service cho Backend (3 phút)
1. Vào **https://portal.azure.com** $\rightarrow$ trên thanh tìm kiếm gõ **`App Services`** $\rightarrow$ bấm **`+ Create`** $\rightarrow$ **`Web App`**.
2. Điền các thông số sau:
   - **Subscription:** `Azure for Students`
   - **Resource Group:** Bấm *Create new* $\rightarrow$ đặt tên `rg-smart-agriculture`
   - **Name:** Đặt tên duy nhất, ví dụ `smart-agriculture-api-khoi` *(link Backend của bạn sẽ là `https://smart-agriculture-api-khoi.azurewebsites.net`)*
   - **Publish:** `Code`
   - **Runtime stack:** `Node 22 LTS`
   - **Operating System:** `Linux`
   - **Region:** `Southeast Asia` *(Singapore — gần Việt Nam & cùng vùng với Supabase)*
   - **Pricing plans:** Chọn **`Basic B1`** *(1.75 GB RAM, ~\$13/tháng — dùng thoải mái hơn 7 tháng bằng \$100 credit sinh viên, hỗ trợ bật Always On 24/7)*.
3. Bấm **Review + create** $\rightarrow$ **Create** $\rightarrow$ đợi ~1 phút rồi bấm **Go to resource**.

---

## Bước 3: Bật Always On & Cấu hình Biến môi trường (3 phút)
1. Trong trang Web App vừa tạo, vào menu bên trái **Settings $\rightarrow$ Configuration**:
   - Mục **Startup Command:** nhập:
     ```
     npm run start:azure
     ```
   - Mục **Always on:** chuyển sang **`On`** $\rightarrow$ bấm **Save**.
2. Vào **Settings $\rightarrow$ Environment variables** $\rightarrow$ thêm toàn bộ biến môi trường giống hệt bên Render (copy từ Render sang):
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = *(chuỗi Supabase Session Pooler)*
   - `CLIENT_URL` = `https://project-datn-nine.vercel.app`
   - `ALLOW_VERCEL_ORIGINS` = `true`
   - `JWT_SECRET` = *(giống bên Render)*
   - `JWT_EXPIRES_IN` = `7d`
   - `MQTT_ENABLED` = `true`
   - `MQTT_BROKER_URL` = *(địa chỉ EMQX Cloud `mqtts://...:8883`)*
   - `MQTT_BACKEND_CLIENT_ID` = `smartagri-backend-azure` *(đặt khác với Render để không bị đá kết nối nếu 2 server cùng bật)*
   - `MQTT_USERNAME` = *(username EMQX Cloud)*
   - `MQTT_PASSWORD` = *(password EMQX Cloud)*
   - `MQTT_TOPIC_PREFIX` = `smart-agriculture/v1`
   - `MQTT_COMMANDS_ENABLED` = `true`
   - `MQTT_AUTOMATION_COMMANDS_ENABLED` = `true`
   - `MQTT_COMMAND_DEVICE_CODE` = `ESP32-GF-A-01`
   - `MQTT_COMMAND_ACTUATOR_CODE` = `PUMP_01`
   - `MQTT_COMMAND_EXPIRY_SECONDS` = `15`
   - `MQTT_PUMP_MAX_RUN_SECONDS` = `5`
   - `MQTT_PUMP_TEST_MODE` = `false`
   - `EMAIL_WEBHOOK_URL` = *(link Google Apps Script `.../exec`)*
   - Bấm **Apply** $\rightarrow$ **Confirm**.

---

## Bước 4: Kết nối tự động Deploy từ GitHub (2 phút)
1. Trong trang Web App trên Azure Portal $\rightarrow$ mục **Overview** $\rightarrow$ bấm nút **`Download publish profile`** ở thanh trên cùng (tải về 1 file `.PublishSettings`).
   *(Nếu nút bị mờ, vào **Settings $\rightarrow$ Configuration $\rightarrow$ SCM Basic Auth Publishing Credentials = On $\rightarrow$ Save** rồi tải lại).*
2. Mở file `.PublishSettings` vừa tải bằng Notepad $\rightarrow$ nhấn `Ctrl + A` rồi `Ctrl + C` copy toàn bộ nội dung.
3. Mở repo GitHub của bạn (**https://github.com/khoii1/Project_DATN**) $\rightarrow$ **Settings $\rightarrow$ Secrets and variables $\rightarrow$ Actions** $\rightarrow$ bấm **New repository secret** tạo 2 secret:
   - Secret 1: Name = `AZURE_WEBAPP_NAME`, Value = *(tên Web App bạn đặt ở Bước 2, ví dụ `smart-agriculture-api-khoi`)*
   - Secret 2: Name = `AZURE_WEBAPP_PUBLISH_PROFILE`, Value = *(dán toàn bộ nội dung file `.PublishSettings`)*
4. Vào tab **Actions** trên GitHub $\rightarrow$ chọn **Deploy Backend to Azure App Service** $\rightarrow$ bấm **Run workflow** để chạy deploy ngay lần đầu!

---

## Bước 5: Chuyển Website (Vercel) & Mobile sang link Azure
Sau khi kiểm tra link `https://<ten-web-app>.azurewebsites.net/api/health` trả về `{"success":true,...}`:
1. **Trên Vercel:** Vào **Settings $\rightarrow$ Environment Variables** $\rightarrow$ sửa `VITE_API_BASE_URL` thành `https://<ten-web-app>.azurewebsites.net/api` $\rightarrow$ **Redeploy**.
2. **Trên Mobile:** Gửi link `https://<ten-web-app>.azurewebsites.net` cho trợ lý để cập nhật mặc định trong App Mobile & `start-mobile.bat`.
3. **Tắt/Suspend Render cũ** để tránh 2 Backend cùng lắng nghe 1 MQTT Broker.
