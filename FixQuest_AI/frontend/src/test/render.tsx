import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ReactElement } from "react";

import { AppRoutes } from "../App";
import { ToastProvider } from "../components/ui/Toast";
import { AuthProvider } from "../lib/auth/AuthContext";
import type {
  Appliance,
  Diagnosis,
  MaintenanceTask,
  Page,
  Technician,
  User,
  Warranty,
} from "../lib/api/types";

export const memberUser: User = {
  id: "user-1",
  email: "member@example.com",
  full_name: "Morgan Member",
  role: "user",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

export const adminUser: User = {
  ...memberUser,
  id: "user-2",
  email: "admin@example.com",
  full_name: "Ada Admin",
  role: "admin",
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function pageOf<T>(
  items: T[],
  options: { page?: number; page_size?: number; total?: number } = {},
): Page<T> {
  const page = options.page ?? 1;
  const pageSize = options.page_size ?? 20;
  const total = options.total ?? items.length;
  return {
    items,
    page,
    page_size: pageSize,
    total,
    total_pages: total ? Math.ceil(total / pageSize) : 0,
  };
}

export function applianceFixture(overrides: Partial<Appliance> = {}): Appliance {
  return {
    id: "appliance-1",
    name: "Living Room AC",
    category: "air_conditioner",
    brand: "ExampleBrand",
    model: "EX-1200",
    serial_number: "SN-DEMO-0001",
    location: "Living room",
    purchase_date: "2025-06-15",
    notes: "Example record",
    status: "active",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

export function maintenanceFixture(
  overrides: Partial<MaintenanceTask> = {},
): MaintenanceTask {
  return {
    id: "maintenance-1",
    appliance_id: "appliance-1",
    title: "Clean the AC filter",
    description: "Rinse the filter and let it dry fully.",
    category: "air_conditioner",
    due_date: "2026-06-20",
    status: "pending",
    recurrence: "quarterly",
    completed_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    is_overdue: false,
    is_upcoming: true,
    days_until_due: 3,
    ...overrides,
  };
}

export function warrantyFixture(overrides: Partial<Warranty> = {}): Warranty {
  return {
    id: "warranty-1",
    appliance_id: "appliance-1",
    appliance_snapshot: {
      name: "Living Room AC",
      category: "air_conditioner",
      brand: "ExampleBrand",
      model: "EX-1200",
    },
    provider_name: "Example Warranty Co.",
    policy_number: "POL-1001",
    coverage_summary: "Parts and labour.",
    starts_on: "2025-06-15",
    expires_on: "2026-06-15",
    status: "expiring_soon",
    days_until_expiry: 20,
    document: null,
    document_upload_available: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

export function technicianFixture(overrides: Partial<Technician> = {}): Technician {
  return {
    id: "technician-1",
    name: "Example Appliance Services",
    business_name: "Example Services LLC",
    service_categories: ["air_conditioner", "refrigerator"],
    service_area: "Example City",
    contact_phone: "+1-555-0100",
    contact_email: "contact@example.com",
    description: "Example directory entry.",
    verification_status: "unverified",
    verified_at: null,
    is_active: true,
    is_demo: false,
    demo_notice: null,
    archived_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

export function diagnosisFixture(overrides: Partial<Diagnosis> = {}): Diagnosis {
  return {
    id: "diagnosis-1",
    appliance_id: "appliance-1",
    appliance_snapshot: {
      name: "Living Room AC",
      category: "air_conditioner",
      brand: "ExampleBrand",
      model: "EX-1200",
    },
    symptoms: "The unit blows warm air and makes a rattling sound.",
    input_summary: "The unit blows warm air and makes a rattling sound.",
    ai_response: {
      summary: "Advisory summary.",
      possible_causes: [],
      safe_checks: [],
      urgency: "medium",
      safety_warnings: [],
      recommended_next_steps: [],
      professional_help_recommended: false,
      disclaimer: "Advisory only.",
    },
    urgency: "medium",
    safety_screened: true,
    safety_flags: [],
    ai_generated: true,
    provider: "test-provider",
    model: "test-model",
    schema_version: "1",
    prompt_version: "1",
    status: "completed",
    created_at: "2026-02-01T10:00:00Z",
    ...overrides,
  };
}

export function errorResponse(
  message: string,
  status: number,
  code = "REQUEST_FAILED",
  details?: Array<{ field: string; message: string }>,
): Response {
  return jsonResponse(
    {
      error: { code, message, details },
      request_id: "req-test",
    },
    status,
  );
}

export function renderWithProviders(
  element: ReactElement = <AppRoutes />,
  route = "/",
) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <ToastProvider>
        <AuthProvider>{element}</AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

export function renderApp(route = "/") {
  return renderWithProviders(<AppRoutes />, route);
}
