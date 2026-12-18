-- 3.2.1 · 桌宠能量与情绪窗口（跨设备一致；SQLite 追加可空列，属 additive 变更）
ALTER TABLE "UserSetting" ADD COLUMN "petEnergy" REAL;
ALTER TABLE "UserSetting" ADD COLUMN "petEnergyAt" DATETIME;
ALTER TABLE "UserSetting" ADD COLUMN "petSadUntil" DATETIME;
