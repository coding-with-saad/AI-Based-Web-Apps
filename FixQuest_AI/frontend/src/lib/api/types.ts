/** Shared API types for the FixQuest AI backend contract. */

export type ApplianceCategory =
  | "air_conditioner"
  | "refrigerator"
  | "washing_machine"
  | "electronics"
  | "other";

export type ApplianceStatus = "active" | "retired";
export type Urgency = "low" | "medium" | "high" | "emergency";
export type MaintenanceStatus = "pending" | "completed" | "skipped";
export type Recurrence = "none" | "monthly" | "quarterly" | "semi_annual" | "annual";
export type WarrantyStatus = "active" | "expiring_soon" | "expired" | "not_started";
export type VerificationStatus = "unverified" | "pending" | "verified";
export type ReviewStatus = "pending" | "approved" | "rejected";
export type NotificationType =
  | "maintenance_due"
  | "overdue_maintenance"
  | "warranty_expiry";
export type NotificationSourceType = "maintenance_task" | "warranty";

export interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface ErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: ErrorDetail[];
  };
  request_id?: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: "user" | "admin";
  is_active: boolean;
  is_demo?: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  firebase_custom_token?: string | null;
}

export interface Appliance {
  id: string;
  name: string;
  category: ApplianceCategory;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  location: string | null;
  purchase_date: string | null;
  notes: string | null;
  status: ApplianceStatus;
  created_at: string;
  updated_at: string;
}

export interface Diagnosis {
  id: string;
  appliance_id: string | null;
  appliance_snapshot: ApplianceSnapshot | null;
  symptoms: string;
  input_summary: string;
  ai_response: DiagnosisResponse;
  urgency: Urgency;
  safety_screened: boolean;
  safety_flags: string[];
  ai_generated: boolean;
  provider: string;
  model: string;
  schema_version: string;
  prompt_version: string;
  status: string;
  created_at: string;
}

export interface ApplianceSnapshot {
  name: string;
  category: ApplianceCategory;
  brand?: string | null;
  model?: string | null;
}

export interface DiagnosisResponse {
  summary: string;
  possible_causes: Array<{
    title: string;
    explanation: string;
    likelihood_label: "low" | "medium" | "high";
  }>;
  safe_checks: string[];
  urgency: Urgency;
  safety_warnings: string[];
  recommended_next_steps: string[];
  professional_help_recommended: boolean;
  disclaimer: string;
}

export interface MaintenanceTask {
  id: string;
  appliance_id: string | null;
  title: string;
  description: string | null;
  category: ApplianceCategory | null;
  due_date: string;
  status: MaintenanceStatus;
  recurrence: Recurrence;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  is_overdue: boolean;
  is_upcoming: boolean;
  days_until_due: number;
}

export interface Warranty {
  id: string;
  appliance_id: string | null;
  appliance_snapshot: ApplianceSnapshot | null;
  provider_name: string;
  policy_number: string | null;
  coverage_summary: string | null;
  starts_on: string;
  expires_on: string;
  status: WarrantyStatus;
  days_until_expiry: number;
  document: DocumentMetadata | null;
  document_upload_available: false;
  created_at: string;
  updated_at: string;
}

export interface DocumentMetadata {
  file_name: string;
  content_type?: string | null;
  size_bytes?: number | null;
}

export interface Technician {
  id: string;
  name: string;
  business_name: string | null;
  service_categories: ApplianceCategory[];
  service_area: string;
  contact_phone: string | null;
  contact_email: string | null;
  description: string | null;
  verification_status: VerificationStatus;
  verified_at: string | null;
  is_active: boolean;
  is_demo: boolean;
  demo_notice: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  category: ApplianceCategory | null;
  appliance_id?: string | null;
  message_count: number;
  created_at: string;
  updated_at: string;
}

export interface MaintenanceTemplate {
  id: string;
  category: ApplianceCategory;
  title: string;
  description: string;
  recurrence: Recurrence;
  default_offset_days: number;
}

export interface DashboardSummary {
  active_appliances: number;
  archived_appliances: number;
  pending_maintenance: number;
  maintenance_due_soon: number;
  maintenance_overdue: number;
  warranties_total: number;
  warranties_expiring_soon: number;
  warranties_expired: number;
  diagnoses_total: number;
  unread_notifications: number;
  recent_appliances: Appliance[];
  recent_maintenance: MaintenanceTask[];
  recent_diagnoses: Diagnosis[];
  expiring_warranties: Warranty[];
}

export interface ConversationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  diagnosis_id: string | null;
  ai_response: DiagnosisResponse | null;
  urgency: Urgency | null;
  safety_flags: string[];
  ai_generated: boolean | null;
  created_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: ConversationMessage[];
}

export interface ConversationList {
  items: Conversation[];
  total: number;
  retention_limit: number;
  retention_notice: string;
}

export interface ConversationExchange {
  user_message: ConversationMessage;
  assistant_message: ConversationMessage;
  diagnosis: Diagnosis;
}

export interface DiagnosisFeedback {
  id: string;
  diagnosis_id: string;
  helpful: boolean;
  corrected_category: ApplianceCategory | null;
  note: string | null;
  created_at: string;
}

export interface Feedback {
  id: string;
  diagnosis_id: string;
  owner_id: string;
  helpful: boolean;
  corrected_category: ApplianceCategory | null;
  note: string | null;
  review_status: ReviewStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  target_collection: string | null;
  target_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  source_type: NotificationSourceType;
  source_id: string;
  dedup_key: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UnreadCountResponse {
  unread_count: number;
}

export interface MarkAllReadResponse {
  updated: number;
  unread_count: number;
}

export interface GenerateRemindersResponse {
  created: number;
  unread_count: number;
}

export interface AdminStats {
  users_total: number;
  users_active: number;
  admins_total: number;
  admins_active: number;
  appliances_total: number;
  appliances_active: number;
  diagnoses_total: number;
  maintenance_tasks_total: number;
  warranties_total: number;
  technicians_total: number;
  technicians_active: number;
  technicians_demo: number;
  feedback_total: number;
  feedback_pending: number;
  feedback_approved: number;
  feedback_rejected: number;
  audit_logs_total: number;
}
