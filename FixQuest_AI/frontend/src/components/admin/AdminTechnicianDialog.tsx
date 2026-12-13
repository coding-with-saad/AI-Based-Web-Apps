import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { categoryOptions } from "../appliances/applianceMeta";
import { verificationOptions } from "../technicians/technicianMeta";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { FormField, Input, Select, Textarea } from "../ui/Input";
import { ApiError } from "../../lib/api/client";
import { adminApi } from "../../lib/api/endpoints";
import type { TechnicianInput } from "../../lib/api/endpoints";
import type {
  ApplianceCategory,
  Technician,
  VerificationStatus,
} from "../../lib/api/types";

interface AdminTechnicianDialogProps {
  open: boolean;
  technician: Technician | null;
  onClose: () => void;
  onSaved: (technician: Technician) => void;
}

interface FormState {
  name: string;
  business_name: string;
  service_categories: ApplianceCategory[];
  service_area: string;
  contact_phone: string;
  contact_email: string;
  description: string;
  verification_status: VerificationStatus;
}

const emptyForm: FormState = {
  name: "",
  business_name: "",
  service_categories: [],
  service_area: "",
  contact_phone: "",
  contact_email: "",
  description: "",
  verification_status: "unverified",
};

function stateFromTechnician(technician: Technician | null): FormState {
  if (!technician) {
    return { ...emptyForm, service_categories: [] };
  }
  return {
    name: technician.name,
    business_name: technician.business_name ?? "",
    service_categories: [...technician.service_categories],
    service_area: technician.service_area,
    contact_phone: technician.contact_phone ?? "",
    contact_email: technician.contact_email ?? "",
    description: technician.description ?? "",
    verification_status: technician.verification_status,
  };
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof ApiError || error instanceof Error
    ? error.message || fallback
    : fallback;
}

export function AdminTechnicianDialog({
  open,
  technician,
  onClose,
  onSaved,
}: AdminTechnicianDialogProps) {
  const editing = technician !== null;
  const [form, setForm] = useState<FormState>(() => stateFromTechnician(technician));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(stateFromTechnician(technician));
      setErrors({});
      setSubmitError(null);
      setSaving(false);
    }
  }, [open, technician]);

  function toggleCategory(category: ApplianceCategory) {
    setForm((current) => ({
      ...current,
      service_categories: current.service_categories.includes(category)
        ? current.service_categories.filter((value) => value !== category)
        : [...current.service_categories, category],
    }));
    setErrors((current) => ({ ...current, service_categories: "" }));
  }

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!form.name.trim()) {
      next.name = "Enter the directory name.";
    }
    if (!form.service_area.trim()) {
      next.service_area = "Enter the service area.";
    }
    if (form.service_categories.length === 0) {
      next.service_categories = "Select at least one service category.";
    }
    const email = form.contact_email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      next.contact_email = "Enter a valid contact email or leave it blank.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate()) {
      return;
    }
    setSaving(true);
    setSubmitError(null);
    const payload: TechnicianInput = {
      name: form.name.trim(),
      business_name: form.business_name.trim() || null,
      service_categories: form.service_categories,
      service_area: form.service_area.trim(),
      contact_phone: form.contact_phone.trim() || null,
      contact_email: form.contact_email.trim() || null,
      description: form.description.trim() || null,
      verification_status: form.verification_status,
    };
    try {
      const saved = editing
        ? await adminApi.updateTechnician(technician.id, payload)
        : await adminApi.createTechnician(payload);
      onSaved(saved);
    } catch (cause) {
      setSubmitError(
        messageOf(
          cause,
          editing
            ? "Unable to update this directory entry."
            : "Unable to create this directory entry.",
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!saving) {
          onClose();
        }
      }}
      title={editing ? "Edit directory entry" : "Add directory entry"}
      description="Directory entries are informational only. Do not claim certification, availability, prices, or ratings."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="admin-technician-form" loading={saving}>
            {editing ? "Save changes" : "Add entry"}
          </Button>
        </>
      }
    >
      <form id="admin-technician-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {submitError ? (
          <Alert variant="danger" title="Could not save">
            {submitError}
          </Alert>
        ) : null}

        <FormField id="tech-name" label="Name" required error={errors.name}>
          <Input
            id="tech-name"
            value={form.name}
            maxLength={120}
            invalid={Boolean(errors.name)}
            onChange={(event) => {
              setForm((current) => ({ ...current, name: event.target.value }));
              setErrors((current) => ({ ...current, name: "" }));
            }}
          />
        </FormField>

        <FormField id="tech-business" label="Business name">
          <Input
            id="tech-business"
            value={form.business_name}
            maxLength={120}
            onChange={(event) =>
              setForm((current) => ({ ...current, business_name: event.target.value }))
            }
          />
        </FormField>

        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium text-ink">
            Service categories
            <span className="ml-1 text-danger" aria-hidden="true">
              *
            </span>
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {categoryOptions.map((option) => (
              <label
                key={option.value}
                className="flex items-center gap-2 rounded-control border border-line px-3 py-2 text-sm text-ink-soft"
              >
                <input
                  type="checkbox"
                  className="size-4 rounded border-line-strong text-brand focus:ring-brand"
                  checked={form.service_categories.includes(option.value)}
                  onChange={() => toggleCategory(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
          {errors.service_categories ? (
            <p className="text-xs font-medium text-danger" role="alert">
              {errors.service_categories}
            </p>
          ) : null}
        </fieldset>

        <FormField id="tech-area" label="Service area" required error={errors.service_area}>
          <Input
            id="tech-area"
            value={form.service_area}
            maxLength={120}
            invalid={Boolean(errors.service_area)}
            onChange={(event) => {
              setForm((current) => ({ ...current, service_area: event.target.value }));
              setErrors((current) => ({ ...current, service_area: "" }));
            }}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="tech-phone" label="Contact phone">
            <Input
              id="tech-phone"
              value={form.contact_phone}
              maxLength={40}
              onChange={(event) =>
                setForm((current) => ({ ...current, contact_phone: event.target.value }))
              }
            />
          </FormField>
          <FormField
            id="tech-email"
            label="Contact email"
            error={errors.contact_email}
          >
            <Input
              id="tech-email"
              type="email"
              value={form.contact_email}
              invalid={Boolean(errors.contact_email)}
              onChange={(event) => {
                setForm((current) => ({ ...current, contact_email: event.target.value }));
                setErrors((current) => ({ ...current, contact_email: "" }));
              }}
            />
          </FormField>
        </div>

        <FormField id="tech-description" label="Description">
          <Textarea
            id="tech-description"
            value={form.description}
            maxLength={2000}
            rows={3}
            onChange={(event) =>
              setForm((current) => ({ ...current, description: event.target.value }))
            }
          />
        </FormField>

        <FormField
          id="tech-verification"
          label="Admin-recorded verification state"
          hint="A directory state, not a certification guarantee."
        >
          <Select
            id="tech-verification"
            value={form.verification_status}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                verification_status: event.target.value as VerificationStatus,
              }))
            }
          >
            {verificationOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </FormField>

        {editing && technician.is_demo ? (
          <Alert variant="info" title="Fictional demo entry">
            Demo status is server-owned and cannot be changed here.
          </Alert>
        ) : null}
      </form>
    </Dialog>
  );
}
