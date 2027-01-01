/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as application_admin_queries from "../application/admin/queries.js";
import type * as application_admin_removeToolAsAdmin from "../application/admin/removeToolAsAdmin.js";
import type * as application_admin_retryDelivery from "../application/admin/retryDelivery.js";
import type * as application_automation_writeBacks from "../application/automation/writeBacks.js";
import type * as application_delivery_delivery from "../application/delivery/delivery.js";
import type * as application_delivery_loanEventPayload from "../application/delivery/loanEventPayload.js";
import type * as application_delivery_retryPolicy from "../application/delivery/retryPolicy.js";
import type * as application_loans_activity from "../application/loans/activity.js";
import type * as application_loans_cancelLoan from "../application/loans/cancelLoan.js";
import type * as application_loans_decideLoan from "../application/loans/decideLoan.js";
import type * as application_loans_markReturned from "../application/loans/markReturned.js";
import type * as application_loans_queries from "../application/loans/queries.js";
import type * as application_loans_requestLoan from "../application/loans/requestLoan.js";
import type * as application_ports from "../application/ports.js";
import type * as application_reminders_dueReminders from "../application/reminders/dueReminders.js";
import type * as application_tools_createTool from "../application/tools/createTool.js";
import type * as application_tools_deleteTool from "../application/tools/deleteTool.js";
import type * as application_tools_queries from "../application/tools/queries.js";
import type * as application_tools_updateTool from "../application/tools/updateTool.js";
import type * as application_users_promoteToAdmin from "../application/users/promoteToAdmin.js";
import type * as application_users_setTrustedLender from "../application/users/setTrustedLender.js";
import type * as application_users_syncUser from "../application/users/syncUser.js";
import type * as crons from "../crons.js";
import type * as domain_dateRange from "../domain/dateRange.js";
import type * as domain_errors from "../domain/errors.js";
import type * as domain_ids from "../domain/ids.js";
import type * as domain_isoDate from "../domain/isoDate.js";
import type * as domain_loan from "../domain/loan.js";
import type * as domain_tool from "../domain/tool.js";
import type * as domain_user from "../domain/user.js";
import type * as http from "../http.js";
import type * as infrastructure_clock from "../infrastructure/clock.js";
import type * as infrastructure_crypto_webhookSignature from "../infrastructure/crypto/webhookSignature.js";
import type * as infrastructure_events_deliveryScheduler from "../infrastructure/events/deliveryScheduler.js";
import type * as infrastructure_events_outboxPublisher from "../infrastructure/events/outboxPublisher.js";
import type * as infrastructure_repos_convexAutomationEventRepo from "../infrastructure/repos/convexAutomationEventRepo.js";
import type * as infrastructure_repos_convexLoanRepo from "../infrastructure/repos/convexLoanRepo.js";
import type * as infrastructure_repos_convexOutboxRepo from "../infrastructure/repos/convexOutboxRepo.js";
import type * as infrastructure_repos_convexToolRepo from "../infrastructure/repos/convexToolRepo.js";
import type * as infrastructure_repos_convexUserRepo from "../infrastructure/repos/convexUserRepo.js";
import type * as infrastructure_repos_convexWebhookReceipts from "../infrastructure/repos/convexWebhookReceipts.js";
import type * as lib_container from "../lib/container.js";
import type * as presentation__builders from "../presentation/_builders.js";
import type * as presentation_admin from "../presentation/admin.js";
import type * as presentation_automation from "../presentation/automation.js";
import type * as presentation_dev from "../presentation/dev.js";
import type * as presentation_loans from "../presentation/loans.js";
import type * as presentation_mappers from "../presentation/mappers.js";
import type * as presentation_outbox from "../presentation/outbox.js";
import type * as presentation_tools from "../presentation/tools.js";
import type * as presentation_users from "../presentation/users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "application/admin/queries": typeof application_admin_queries;
  "application/admin/removeToolAsAdmin": typeof application_admin_removeToolAsAdmin;
  "application/admin/retryDelivery": typeof application_admin_retryDelivery;
  "application/automation/writeBacks": typeof application_automation_writeBacks;
  "application/delivery/delivery": typeof application_delivery_delivery;
  "application/delivery/loanEventPayload": typeof application_delivery_loanEventPayload;
  "application/delivery/retryPolicy": typeof application_delivery_retryPolicy;
  "application/loans/activity": typeof application_loans_activity;
  "application/loans/cancelLoan": typeof application_loans_cancelLoan;
  "application/loans/decideLoan": typeof application_loans_decideLoan;
  "application/loans/markReturned": typeof application_loans_markReturned;
  "application/loans/queries": typeof application_loans_queries;
  "application/loans/requestLoan": typeof application_loans_requestLoan;
  "application/ports": typeof application_ports;
  "application/reminders/dueReminders": typeof application_reminders_dueReminders;
  "application/tools/createTool": typeof application_tools_createTool;
  "application/tools/deleteTool": typeof application_tools_deleteTool;
  "application/tools/queries": typeof application_tools_queries;
  "application/tools/updateTool": typeof application_tools_updateTool;
  "application/users/promoteToAdmin": typeof application_users_promoteToAdmin;
  "application/users/setTrustedLender": typeof application_users_setTrustedLender;
  "application/users/syncUser": typeof application_users_syncUser;
  crons: typeof crons;
  "domain/dateRange": typeof domain_dateRange;
  "domain/errors": typeof domain_errors;
  "domain/ids": typeof domain_ids;
  "domain/isoDate": typeof domain_isoDate;
  "domain/loan": typeof domain_loan;
  "domain/tool": typeof domain_tool;
  "domain/user": typeof domain_user;
  http: typeof http;
  "infrastructure/clock": typeof infrastructure_clock;
  "infrastructure/crypto/webhookSignature": typeof infrastructure_crypto_webhookSignature;
  "infrastructure/events/deliveryScheduler": typeof infrastructure_events_deliveryScheduler;
  "infrastructure/events/outboxPublisher": typeof infrastructure_events_outboxPublisher;
  "infrastructure/repos/convexAutomationEventRepo": typeof infrastructure_repos_convexAutomationEventRepo;
  "infrastructure/repos/convexLoanRepo": typeof infrastructure_repos_convexLoanRepo;
  "infrastructure/repos/convexOutboxRepo": typeof infrastructure_repos_convexOutboxRepo;
  "infrastructure/repos/convexToolRepo": typeof infrastructure_repos_convexToolRepo;
  "infrastructure/repos/convexUserRepo": typeof infrastructure_repos_convexUserRepo;
  "infrastructure/repos/convexWebhookReceipts": typeof infrastructure_repos_convexWebhookReceipts;
  "lib/container": typeof lib_container;
  "presentation/_builders": typeof presentation__builders;
  "presentation/admin": typeof presentation_admin;
  "presentation/automation": typeof presentation_automation;
  "presentation/dev": typeof presentation_dev;
  "presentation/loans": typeof presentation_loans;
  "presentation/mappers": typeof presentation_mappers;
  "presentation/outbox": typeof presentation_outbox;
  "presentation/tools": typeof presentation_tools;
  "presentation/users": typeof presentation_users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
