import { useEffect, useId, useState } from "react";
import type { FormEvent } from "react";

import { ApiError } from "../../lib/api/client";
import { maintenanceApi } from "../../lib/api/endpoints";
import type {
  Appliance,
  ApplianceCategory,
  MaintenanceTask,
  MaintenanceTemplate,
  Recurrence,
} from "../../lib/api/types";
import { addDaysIsoDate, todayIsoDate } from "../../lib/utils/date";
import { categoryOptions } from "../appliances/applianceMeta";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { FormField, Input, Select, Textarea } from "../ui/Input";
import { useToast } from "../ui/Toast";
import { recurrenceOptions } from "./maintenanceMeta";

type FieldErrors = Record<string, string>;

interface FormValues {
  title: string;
  description: string;
  category: ApplianceCategory | "";
  due_date: string;
  recurrence: Recurrence;
  appliance_id: string;
}

function valuesFrom(
  task?: MaintenanceTask | null,
  initialApplianceId?: string,
): FormValues {
  return {
    title: task?.title ?? "",
    description: task?.description ?? "",
    category: task?.category ?? "",
    due_date: task?.due_date ?? todayIsoDate(),
    recurrence: task?.recurrence ?? "none",
    appliance_id: task?.appliance_id ?? initialApplianceId ?? "",
  };
}

function optional(value: string): string | null {
  const cleaned = value.trim();
  return cleaned ? cleaned : null;
}

function validate(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  const title = values.title.trim();
  if (!title) {
    errors.title = "Enter a task title.";
  } else if (title.length > 120) {
    errors.title = "Title must be 120 characters or fewer.";
  }
  if (!values.due_date) {
    errors.due_date = "Choose a due date.";
  }
  if (values.description.length > 2000) {
    errors.description = "Description must be 2,000 characters or fewer.";
  }
  return errors;
}

export interface MaintenanceFormDialogProps {
  open: boolean;
  onClose: () => void;
  task?: MaintenanceTask | null;
  initialApplianceId?: string;
  appliances: Appliance[];
  onSaved: (task: MaintenanceTask, created: boolean) => void;
}

export function MaintenanceFormDialog({
  open,
  onClose,
  task,
  initialApplianceId,
  appliances,
  onSaved,
}: MaintenanceFormDialogProps) {
  const { toast } = useToast();
  const formId = useId();
  const editing = Boolean(task);
  const [values, setValues] = useState<FormValues>(() =>
    valuesFrom(task, initialApplianceId),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [templates, setTemplates] = useState<MaintenanceTemplate[]>([]);

  useEffect(() => {
    if (open) {
      setValues(valuesFrom(task, initialApplianceId));
      setErrors({});
      setFormError(null);
      setSubmitting(false);
    }
  }, [open, task, initialApplianceId]);

  useEffect(() => {
    if (!open) {
      return;
    }
    let current = true;
    maintenanceApi
      .templates()
      .then((result) => {
        if (current) {
          setTemplates(result.items);
        }
      })
      .catch(() => {
        if (current) {
          setTemplates([]);
        }
      });
    return () => {
      current = false;
    };
  }, [open]);

  const selectedAppliance = appliances.find(
    (appliance) => appliance.id === values.appliance_id,
  );
  const contextCategory = values.category || selectedAppliance?.category || "";
  const relevantTemplates = contextCategory
    ? templates.filter((template) => template.category === contextCategory)
    : templates;

  const applyTemplate = (template: MaintenanceTemplate) => {
    setValues((current) => ({
      ...current,
      title: template.title,
      description: template.description,
      category: template.category,
      recurrence: template.recurrence,
      due_date: addDaysIsoDate(todayIsoDate(), template.default_offset_days),
    }));
    setErrors({});
  };

  const update = <K extends keyof FormValues>(
    field: K,
    value: FormValues[K],
  ) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: "" }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const nextErrors = validate(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    const payload = {
      title: values.title.trim(),
      description: optional(values.description),
      category: (values.category || null) as ApplianceCategory | null,
      due_date: values.due_date,
      recurrence: values.recurrence,
      appliance_id: values.appliance_id || null,
    };

    setSubmitting(true);
    try {
      const saved =
        editing && task
          ? await maintenanceApi.update(task.id, payload)
          : await maintenanceApi.create(payload);
      toast({
        title: editing ? "Task updated" : "Task added",
        description: `${saved.title} was saved to your maintenance plan.`,
        variant: "success",
      });
      onSaved(saved, !editing);
      onClose();
    } catch (cause) {
      if (cause instanceof ApiError) {
        const fieldErrors: FieldErrors = {};
        for (const detail of cause.details) {
          if (detail.field in values && !fieldErrors[detail.field]) {
            fieldErrors[detail.field] = detail.message;
          }
        }
        if (Object.keys(fieldErrors).length > 0) {
          setErrors(fieldErrors);
        }
        setFormError(cause.message);
      } else {
        setFormError("Unable to save this task. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
      title={editing ? "Edit maintenance task" : "Add maintenance task"}
      description={
        editing
          ? "Update the task details. Completion and skip actions stay separate."
          : "Plan routine care with a date-only due date. No reminders are sent."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {submitting ? "Saving…" : editing ? "Save changes" : "Add task"}
          </Button>
        </>
      }
    >
      <form id={formId} className="space-y-4" onSubmit={handleSubmit} noValidate>
        {formError ? (
          <Alert variant="danger" title="Could not save maintenance task">
            {formError}
          </Alert>
        ) : null}

        {!editing && relevantTemplates.length > 0 ? (
          <div className="rounded-control border border-line bg-canvas p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Suggested care tasks
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {relevantTemplates.map((template) => (
                <Button
                  key={template.id}
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => applyTemplate(template)}
                  disabled={submitting}
                  title={template.description}
                >
                  {template.title}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        <FormField id="maintenance-title" label="Task title" required error={errors.title}>
          <Input
            id="maintenance-title"
            autoFocus
            placeholder="Clean the AC filter"
            value={values.title}
            onChange={(event) => update("title", event.target.value)}
            invalid={Boolean(errors.title)}
            disabled={submitting}
            aria-describedby={errors.title ? "maintenance-title-error" : undefined}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="maintenance-due-date"
            label="Due date"
            required
            hint="Date only, stored as a calendar date."
            error={errors.due_date}
          >
            <Input
              id="maintenance-due-date"
              type="date"
              value={values.due_date}
              onChange={(event) => update("due_date", event.target.value)}
              invalid={Boolean(errors.due_date)}
              disabled={submitting}
              aria-describedby={
                errors.due_date
                  ? "maintenance-due-date-error"
                  : "maintenance-due-date-hint"
              }
            />
          </FormField>

          <FormField id="maintenance-recurrence" label="Repeats">
            <Select
              id="maintenance-recurrence"
              value={values.recurrence}
              onChange={(event) =>
                update("recurrence", event.target.value as Recurrence)
              }
              disabled={submitting}
            >
              {recurrenceOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="maintenance-appliance" label="Appliance">
            <Select
              id="maintenance-appliance"
              value={values.appliance_id}
              onChange={(event) => update("appliance_id", event.target.value)}
              disabled={submitting}
            >
              <option value="">No linked appliance</option>
              {appliances.map((appliance) => (
                <option key={appliance.id} value={appliance.id}>
                  {appliance.name}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField id="maintenance-category" label="Category">
            <Select
              id="maintenance-category"
              value={values.category}
              onChange={(event) =>
                update("category", event.target.value as ApplianceCategory | "")
              }
              disabled={submitting}
            >
              <option value="">No category</option>
              {categoryOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <FormField
          id="maintenance-description"
          label="Description"
          hint="Optional. Up to 2,000 characters."
          error={errors.description}
        >
          <Textarea
            id="maintenance-description"
            rows={3}
            placeholder="What needs to be done?"
            value={values.description}
            onChange={(event) => update("description", event.target.value)}
            invalid={Boolean(errors.description)}
            disabled={submitting}
            aria-describedby={
              errors.description
                ? "maintenance-description-error"
                : "maintenance-description-hint"
            }
          />
        </FormField>
      </form>
    </Dialog>
  );
}
