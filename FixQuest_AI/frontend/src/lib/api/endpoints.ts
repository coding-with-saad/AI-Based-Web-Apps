/** Typed endpoint helpers grouped by backend module. */

import { api } from "./client";
import type {
  AdminStats,
  Appliance,
  ApplianceCategory,
  ApplianceStatus,
  AppNotification,
  AuditLog,
  AuthTokenResponse,
  ConversationDetail,
  ConversationExchange,
  ConversationList,
  DashboardSummary,
  Diagnosis,
  DiagnosisFeedback,
  Feedback,
  GenerateRemindersResponse,
  MaintenanceStatus,
  MaintenanceTask,
  MaintenanceTemplate,
  NotificationType,
  WarrantyStatus,
  MarkAllReadResponse,
  Page,
  ReviewStatus,
  Technician,
  UnreadCountResponse,
  Urgency,
  User,
  VerificationStatus,
  Warranty,
} from "./types";

// AI requests can include bounded provider retries on the backend; wait longer
// than the default API timeout so a retried diagnosis is not aborted early.
const AI_REQUEST_TIMEOUT_MS = 75_000;

export interface PaginationQuery {
  page?: number;
  page_size?: number;
}

export interface ApplianceInput {
  name: string;
  category: ApplianceCategory;
  brand?: string | null;
  model?: string | null;
  serial_number?: string | null;
  location?: string | null;
  purchase_date?: string | null;
  notes?: string | null;
  status?: ApplianceStatus;
}

export interface MaintenanceInput {
  title: string;
  description?: string | null;
  category?: ApplianceCategory | null;
  due_date: string;
  recurrence?: "none" | "monthly" | "quarterly" | "semi_annual" | "annual";
  appliance_id?: string | null;
}

export interface MaintenanceUpdateInput extends Partial<MaintenanceInput> {
  status?: MaintenanceStatus;
}

export interface WarrantyInput {
  provider_name: string;
  policy_number?: string | null;
  coverage_summary?: string | null;
  starts_on: string;
  expires_on: string;
  appliance_id?: string | null;
}

export interface TechnicianInput {
  name: string;
  business_name?: string | null;
  service_categories: ApplianceCategory[];
  service_area: string;
  contact_phone?: string | null;
  contact_email?: string | null;
  description?: string | null;
  verification_status?: VerificationStatus;
}

export interface TechnicianUpdateInput extends Partial<TechnicianInput> {
  is_active?: boolean;
}

export const authApi = {
  register: (input: { email: string; password: string; full_name: string }) =>
    api.post<User>("/v1/auth/register", input, {
      auth: false,
      suppressUnauthorizedHandler: true,
    }),
  login: (input: { email: string; password: string }) =>
    api.post<AuthTokenResponse>("/v1/auth/login", input, {
      auth: false,
      suppressUnauthorizedHandler: true,
    }),
  me: () => api.get<User>("/v1/auth/me"),
  updateProfile: (input: {
    full_name?: string;
    current_password?: string;
    new_password?: string;
  }) => api.patch<User>("/v1/auth/me", input),
};

export const appliancesApi = {
  list: (
    query?: PaginationQuery & {
      category?: ApplianceCategory;
      status?: ApplianceStatus;
      search?: string;
    },
  ) => api.get<Page<Appliance>>("/v1/appliances", { query }),
  get: (id: string) => api.get<Appliance>(`/v1/appliances/${id}`),
  create: (input: ApplianceInput) => api.post<Appliance>("/v1/appliances", input),
  update: (id: string, input: Partial<ApplianceInput>) =>
    api.put<Appliance>(`/v1/appliances/${id}`, input),
  remove: (id: string) => api.delete(`/v1/appliances/${id}`),
};

export const diagnosesApi = {
  list: (
    query?: PaginationQuery & {
      appliance_id?: string;
      urgency?: Urgency;
      search?: string;
    },
  ) => api.get<Page<Diagnosis>>("/v1/diagnoses", { query }),
  get: (id: string) => api.get<Diagnosis>(`/v1/diagnoses/${id}`),
  create: (input: {
    symptoms: string;
    appliance_id?: string | null;
    category?: ApplianceCategory | null;
  }) => api.post<Diagnosis>("/v1/diagnoses", input, { timeoutMs: AI_REQUEST_TIMEOUT_MS }),
  submitFeedback: (
    id: string,
    input: {
      helpful: boolean;
      corrected_category?: ApplianceCategory | null;
      note?: string | null;
    },
  ) => api.post<DiagnosisFeedback>(`/v1/diagnoses/${id}/feedback`, input),
};

export const conversationsApi = {
  list: (query?: PaginationQuery & { search?: string }) =>
    api.get<ConversationList>("/v1/conversations", { query }),
  get: (id: string) => api.get<ConversationDetail>(`/v1/conversations/${id}`),
  create: (input: {
    title?: string | null;
    category?: ApplianceCategory | null;
    appliance_id?: string | null;
  }) => api.post<ConversationDetail>("/v1/conversations", input),
  exchange: (id: string, content: string) =>
    api.post<ConversationExchange>(
      `/v1/conversations/${id}/exchange`,
      { content },
      { timeoutMs: AI_REQUEST_TIMEOUT_MS },
    ),
  remove: (id: string) => api.delete(`/v1/conversations/${id}`),
};

export const maintenanceApi = {
  list: (
    query?: PaginationQuery & {
      status?: MaintenanceStatus;
      appliance_id?: string;
      due_before?: string;
      search?: string;
    },
  ) => api.get<Page<MaintenanceTask>>("/v1/maintenance", { query }),
  get: (id: string) => api.get<MaintenanceTask>(`/v1/maintenance/${id}`),
  templates: (category?: ApplianceCategory) =>
    api.get<{ items: MaintenanceTemplate[] }>("/v1/maintenance/templates", {
      query: category ? { category } : undefined,
    }),
  create: (input: MaintenanceInput) =>
    api.post<MaintenanceTask>("/v1/maintenance", input),
  update: (id: string, input: MaintenanceUpdateInput) =>
    api.put<MaintenanceTask>(`/v1/maintenance/${id}`, input),
  complete: (id: string) =>
    api.post<MaintenanceTask>(`/v1/maintenance/${id}/complete`),
  snooze: (id: string, due_date?: string) =>
    api.post<MaintenanceTask>(
      `/v1/maintenance/${id}/snooze`,
      due_date ? { due_date } : {},
    ),
  remove: (id: string) => api.delete(`/v1/maintenance/${id}`),
};

export const warrantiesApi = {
  list: (
    query?: PaginationQuery & {
      appliance_id?: string;
      expiring_before?: string;
      status?: WarrantyStatus;
      search?: string;
    },
  ) => api.get<Page<Warranty>>("/v1/warranties", { query }),
  get: (id: string) => api.get<Warranty>(`/v1/warranties/${id}`),
  create: (input: WarrantyInput) => api.post<Warranty>("/v1/warranties", input),
  update: (id: string, input: Partial<WarrantyInput>) =>
    api.put<Warranty>(`/v1/warranties/${id}`, input),
  remove: (id: string) => api.delete(`/v1/warranties/${id}`),
};

export const dashboardApi = {
  summary: () => api.get<DashboardSummary>("/v1/dashboard/summary"),
};

export const notificationsApi = {
  list: (
    query?: PaginationQuery & {
      search?: string;
      unread?: boolean;
      type?: NotificationType;
    },
  ) => api.get<Page<AppNotification>>("/v1/notifications", { query }),
  unreadCount: () =>
    api.get<UnreadCountResponse>("/v1/notifications/unread-count"),
  markRead: (id: string) =>
    api.post<AppNotification>(`/v1/notifications/${id}/read`),
  markAllRead: () =>
    api.post<MarkAllReadResponse>("/v1/notifications/read-all"),
  generate: () =>
    api.post<GenerateRemindersResponse>("/v1/notifications/generate"),
};

export const techniciansApi = {
  list: (
    query?: PaginationQuery & {
      category?: ApplianceCategory;
      service_area?: string;
    },
  ) => api.get<Page<Technician>>("/v1/technicians", { query }),
  get: (id: string) => api.get<Technician>(`/v1/technicians/${id}`),
};

export const adminApi = {
  users: (query?: PaginationQuery & { search?: string; role?: string; is_active?: boolean }) =>
    api.get<Page<User>>("/v1/admin/users", { query }),
  updateUser: (id: string, input: { role?: "user" | "admin"; is_active?: boolean }) =>
    api.patch<User>(`/v1/admin/users/${id}`, input),
  stats: () => api.get<AdminStats>("/v1/admin/stats"),
  feedback: (
    query?: PaginationQuery & {
      review_status?: ReviewStatus;
      search?: string;
    },
  ) => api.get<Page<Feedback>>("/v1/admin/feedback", { query }),
  reviewFeedback: (id: string, input: { decision: "approved" | "rejected"; note?: string }) =>
    api.post<Feedback>(`/v1/admin/feedback/${id}/review`, input),
  auditLogs: (query?: PaginationQuery & { action?: string }) =>
    api.get<Page<AuditLog>>("/v1/admin/audit-logs", { query }),
  technicians: (
    query?: PaginationQuery & {
      is_active?: boolean;
      category?: ApplianceCategory;
      service_area?: string;
    },
  ) => api.get<Page<Technician>>("/v1/admin/technicians", { query }),
  technician: (id: string) =>
    api.get<Technician>(`/v1/admin/technicians/${id}`),
  createTechnician: (input: TechnicianInput) =>
    api.post<Technician>("/v1/admin/technicians", input),
  updateTechnician: (id: string, input: TechnicianUpdateInput) =>
    api.put<Technician>(`/v1/admin/technicians/${id}`, input),
  archiveTechnician: (id: string) =>
    api.post<Technician>(`/v1/admin/technicians/${id}/archive`),
};
