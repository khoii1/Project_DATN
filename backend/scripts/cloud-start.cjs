"use strict";

const { execSync } = require("child_process");
const { PrismaClient } = require("@prisma/client");

async function bootstrapAndStart() {
  const forcePush = (process.env.FORCE_DB_PUSH || "").toLowerCase() === "true";
  let needsPush = forcePush;
  let needsSeed = false;

  if (!needsPush) {
    const prisma = new PrismaClient();
    try {
      const syncedCount = await prisma.user.count({
        where: {
          email: { in: ["admin@gmail.com", "owner@gmail.com", "staff@gmail.com"] },
        },
      });
      if (syncedCount < 3) {
        needsSeed = true;
      } else {
        console.log("[Cloud Boot] Cơ sở dữ liệu Supabase đã sẵn sàng, bỏ qua prisma db push để tiết kiệm RAM.");
      }
    } catch {
      needsPush = true;
      needsSeed = true;
    } finally {
      try {
        await prisma.$disconnect();
      } catch {}
    }
  }

  if (needsPush) {
    console.log("[Cloud Boot] Đang đồng bộ cấu trúc bảng dữ liệu lên PostgreSQL (Supabase)...");
    try {
      execSync("npx prisma db push --skip-generate --accept-data-loss", {
        stdio: "inherit",
      });
    } catch (err) {
      console.error("[Cloud Boot] Cảnh báo khi chạy prisma db push:", err?.message || err);
    }
  }

  if (needsSeed) {
    console.log("[Cloud Boot] Đang đồng bộ 3 tài khoản mặc định (@gmail.com / Admin123) và dữ liệu mẫu...");
    try {
      execSync("npm run prisma:seed", { stdio: "inherit" });
    } catch (err) {
      console.error("[Cloud Boot] Không thể seed dữ liệu:", err?.message || err);
    }
  }

  console.log("[Cloud Boot] Khởi động Smart Agriculture API Server (chế độ tiết kiệm RAM)...");
  require("../dist/server.js");
}

bootstrapAndStart();
