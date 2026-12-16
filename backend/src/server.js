import "./env.js";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { initializeDatabase } from "./db/startup.js";
import { createWhatsappWebhookRouter } from "./routes/whatsapp-webhook.js";
import { startWhatsappWebhookWorker } from "./services/whatsapp-webhook/worker.js";
import authRoutes from "./routes/auth.js";
import requestRoutes from "./routes/requests.js";
import notificationRoutes from "./routes/notifications.js";
import animalRoutes from "./routes/animals.js";
import adoptionRoutes from "./routes/adoptions.js";
import dashboardRoutes from "./routes/dashboard.js";
import accessRequestRoutes from "./routes/accessRequests.js";
import scheduleRoutes from "./routes/schedule.js";
import configRoutes from "./routes/config.js";
import aiRoutes from "./routes/ai.js";
import municipalityRoutes from "./routes/municipalities.js";
import auditRoutes from "./routes/audit.js";
import whatsappRoutes from "./routes/whatsapp.js";
import whatsappTemplateRoutes from "./routes/whatsapp-templates.js";
import whatsappFlowRoutes from "./routes/whatsapp-flow.js";
import { FLOW_ENDPOINT_PATH } from "./services/whatsapp-flow/flow-contract.js";
import whatsappAttendanceRoutes from "./routes/whatsapp-attendance.js";
import attendanceSettingsRoutes from "./routes/attendance-settings.js";
import medicationSettingsRoutes from "./routes/medication-settings.js";
import smsRoutes from "./routes/sms.js";
import emailRoutes from "./routes/email.js";
import messageQuotaRoutes from "./routes/message-quota.js";
import municipalityImageRoutes from "./routes/municipality-images.js";
import requestAccessRoutes from "./routes/request-access.js";
import { createAdoptionShareRouter } from "./routes/adoption-share.js";
import { startWaitWorker } from "./services/whatsapp-attendance/attendance-wait.js";
import { startProcedureReminders } from "./services/notifications/procedure-reminders.js";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.resolve(__dirname, "../../dist");

// The webhook verifies the signature against the raw bytes before any JSON parser runs.
app.use("/api/whatsapp/webhook", createWhatsappWebhookRouter());

app.use(cors());
// The WhatsApp Flow's endpoint reads its own raw body (the Meta signs it), so it comes before the JSON parser.
app.use(FLOW_ENDPOINT_PATH, whatsappFlowRoutes);
app.use(express.json({ limit: "16mb" }));
app.use(express.urlencoded({ extended: true, limit: "16mb" }));
app.use("/api", (_req, res, next) => { res.setHeader("Content-Type", "application/json; charset=utf-8"); next(); });

app.use("/api/auth", authRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/animals", animalRoutes);
app.use("/api/adoptions", adoptionRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/access-requests", accessRequestRoutes);
app.use("/api/schedule", scheduleRoutes);
app.use("/api/config", configRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/municipalities", municipalityRoutes);
app.use("/api/audit", auditRoutes);
app.use("/api/whatsapp/attendances", whatsappAttendanceRoutes);
app.use("/api/attendance-settings", attendanceSettingsRoutes);
app.use("/api/medication-settings", medicationSettingsRoutes);
app.use("/api/whatsapp", whatsappRoutes);
app.use("/api/whatsapp", whatsappTemplateRoutes);
app.use("/api/sms", smsRoutes);
app.use("/api/email", emailRoutes);
app.use("/api/message-quota", messageQuotaRoutes);
app.use("/api/public/municipalities", municipalityImageRoutes);
app.use("/api/request-access", requestAccessRoutes);
app.use(createAdoptionShareRouter({ indexHtmlPath: path.join(distPath, "index.html") }));

app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/assets", express.static(path.join(distPath, "assets"), {
  immutable: true,
  maxAge: "1y",
}));
app.use("/assets", (_req, res) => res.status(404).type("text/plain").send("Asset not found"));
app.use(express.static(distPath, {
  setHeaders(res, filePath) {
    if (filePath.endsWith("index.html") || filePath.endsWith("sw.js")) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    }
  },
}));
app.get("*", (_req, res) => res.sendFile(path.join(distPath, "index.html")));

const PORT = process.env.PORT || 3002;

initializeDatabase()
  .then(() => app.listen(PORT, () => {
    console.info(`App rodando em http://localhost:${PORT}`);
    startProcedureReminders();
    startWaitWorker();
    startWhatsappWebhookWorker();
  }))
  .catch((err) => { console.error("Erro ao iniciar:", err); process.exit(1); });
