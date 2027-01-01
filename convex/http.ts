import { httpRouter } from "convex/server";
import { automationErrorHttp, dueRemindersHttp, reminderStatusHttp } from "./presentation/automation";

/**
 * The only HTTP surface: three signed, POST-only endpoints for n8n (PLAN.md §7.4,
 * least privilege). Nothing generic, nothing that reads arbitrary data.
 */
const http = httpRouter();

http.route({ path: "/api/due-reminders", method: "POST", handler: dueRemindersHttp });
http.route({ path: "/api/reminder-status", method: "POST", handler: reminderStatusHttp });
http.route({ path: "/api/automation-error", method: "POST", handler: automationErrorHttp });

export default http;
