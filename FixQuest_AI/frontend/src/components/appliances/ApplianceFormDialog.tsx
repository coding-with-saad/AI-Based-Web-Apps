import { useEffect, useId, useState } from "react";
import type { FormEvent } from "react";

import { ApiError } from "../../lib/api/client";
import { appliancesApi, maintenanceApi } from "../../lib/api/endpoints";
import type { Appliance, ApplianceCategory, MaintenanceTemplate } from "../../lib/api/types";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { FormField, Input, Select, Textarea } from "../ui/Input";
import { useToast } from "../ui/Toast";
import { categoryOptions } from "./applianceMeta";

type FieldErrors = Record<string, string>;

interface FormValues {
  name: string;
  category: ApplianceCategory | "";
  brand: string;
  model: string;
  serial_number: string;
  location: string;
  purchase_date: string;
  notes: string;
}

const emptyValues: FormValues = {
  name: "",
  category: "",
  brand: "",
  model: "",
  serial_number: "",
  location: "",
  purchase_date: "",
  notes: "",
};

function valuesFrom(appliance?: Appliance): FormValues {
  if (!appliance) {
    return { ...emptyValues };
  }
  return {
    name: appliance.name,
    category: appliance.category,
    brand: appliance.brand ?? "",
    model: appliance.model ?? "",
    serial_number: appliance.serial_number ?? "",
    location: appliance.location ?? "",
    purchase_date: appliance.purchase_date?.slice(0, 10) ?? "",
    notes: appliance.notes ?? "",
  };
}

function optional(value: string): string | null {
  const cleaned = value.trim();
  return cleaned ? cleaned : null;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function validate(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  const name = values.name.trim();
  if (!name) {
    errors.name = "Enter an appliance name.";
  } else if (name.length > 120) {
    errors.name = "Name must be 120 characters or fewer.";
  }

  if (!values.category) {
    errors.category = "Choose a category.";
  }

  const limits: Array<[keyof FormValues, number, string]> = [
    ["brand", 80, "Brand must be 80 characters or fewer."],
    ["model", 80, "Model must be 80 characters or fewer."],
    ["serial_number", 120, "Serial number must be 120 characters or fewer."],
    ["location", 80, "Location must be 80 characters or fewer."],
    ["notes", 2000, "Notes must be 2,000 characters or fewer."],
  ];
  for (const [field, limit, message] of limits) {
    if (values[field].length > limit) {
      errors[field] = message;
    }
  }

  if (values.purchase_date && values.purchase_date > todayIsoDate()) {
    errors.purchase_date = "Purchase date cannot be in the future.";
  }

  return errors;
}

export interface ApplianceFormDialogProps {
  open: boolean;
  onClose: () => void;
  appliance?: Appliance | null;
  onSaved: (appliance: Appliance, created: boolean) => void;
}

export function ApplianceFormDialog({
  open,
  onClose,
  appliance,
  onSaved,
}: ApplianceFormDialogProps) {
  const { toast } = useToast();
  const formId = useId();
  const editing = Boolean(appliance);
  const [values, setValues] = useState<FormValues>(() => valuesFrom(appliance ?? undefined));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [templates, setTemplates] = useState<MaintenanceTemplate[]>([]);

  useEffect(() => {
    if (open) {
      setValues(valuesFrom(appliance ?? undefined));
      setErrors({});
      setFormError(null);
      setSubmitting(false);
    }
  }, [open, appliance]);

  useEffect(() => {
    if (!open || appliance) {
      setTemplates([]);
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
  }, [open, appliance]);

  const categoryTemplates = values.category
    ? templates.filter((template) => template.category === values.category)
    : [];

  const update = <K extends keyof FormValues>(field: K, value: FormValues[K]) => {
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
      name: values.name.trim(),
      category: values.category as ApplianceCategory,
      brand: optional(values.brand),
      model: optional(values.model),
      serial_number: optional(values.serial_number),
      location: optional(values.location),
      purchase_date: values.purchase_date || null,
      notes: optional(values.notes),
    };

    setSubmitting(true);
    try {
      const saved = editing && appliance
        ? await appliancesApi.update(appliance.id, payload)
        : await appliancesApi.create(payload);
      toast({
        title: editing ? "Appliance updated" : "Appliance added",
        description: `${saved.name} was saved to your inventory.`,
        variant: "success",
      });
      onSaved(saved, !editing);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        const fieldErrors: FieldErrors = {};
        for (const detail of error.details) {
          if (detail.field in emptyValues && !fieldErrors[detail.field]) {
            fieldErrors[detail.field] = detail.message;
          }
        }
        if (Object.keys(fieldErrors).length > 0) {
          setErrors(fieldErrors);
        }
        setFormError(error.message);
      } else {
        setFormError("Unable to save this appliance. Please try again.");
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
      title={editing ? "Edit appliance" : "Add appliance"}
      description={
        editing
          ? "Update the details used by future guidance and records."
          : "Start with the essentials. You can fill in the rest at any time."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {submitting ? "Saving…" : editing ? "Save changes" : "Add appliance"}
          </Button>
        </>
      }
    >
      <form id={formId} className="space-y-4" onSubmit={handleSubmit} noValidate>
        {!editing && categoryTemplates.length > 0 ? (
          <div className="rounded-control border border-line bg-canvas p-3 text-xs leading-5 text-muted">
            <p className="font-semibold text-ink-soft">Suggested maintenance for this category</p>
            <p className="mt-1">
              {categoryTemplates.map((template) => template.title).join(" · ")}
            </p>
            <p className="mt-1">
              You can add these as maintenance tasks after saving the appliance.
            </p>
          </div>
        ) : null}
        {formError ? (
          <Alert variant="danger" title="Could not save appliance">
            {formError}
          </Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="appliance-name" label="Name" required error={errors.name}>
            <Input
              id="appliance-name"
              autoFocus
              placeholder="Living room AC"
              value={values.name}
              onChange={(event) => update("name", event.target.value)}
              invalid={Boolean(errors.name)}
              disabled={submitting}
              aria-describedby={errors.name ? "appliance-name-error" : undefined}
            />
          </FormField>

          <FormField id="appliance-category" label="Category" required error={errors.category}>
            <Select
              id="appliance-category"
              value={values.category}
              onChange={(event) =>
                update("category", event.target.value as ApplianceCategory | "")
              }
              invalid={Boolean(errors.category)}
              disabled={submitting}
              aria-describedby={errors.category ? "appliance-category-error" : undefined}
            >
              <option value="">Choose a category</option>
              {categoryOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="appliance-brand" label="Brand" error={errors.brand}>
            <Input
              id="appliance-brand"
              placeholder="ExampleBrand"
              value={values.brand}
              onChange={(event) => update("brand", event.target.value)}
              invalid={Boolean(errors.brand)}
              disabled={submitting}
              aria-describedby={errors.brand ? "appliance-brand-error" : undefined}
            />
          </FormField>

          <FormField id="appliance-model" label="Model" error={errors.model}>
            <Input
              id="appliance-model"
              placeholder="EX-1200"
              value={values.model}
              onChange={(event) => update("model", event.target.value)}
              invalid={Boolean(errors.model)}
              disabled={submitting}
              aria-describedby={errors.model ? "appliance-model-error" : undefined}
            />
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="appliance-location" label="Location" error={errors.location}>
            <Input
              id="appliance-location"
              placeholder="Living room"
              value={values.location}
              onChange={(event) => update("location", event.target.value)}
              invalid={Boolean(errors.location)}
              disabled={submitting}
              aria-describedby={errors.location ? "appliance-location-error" : undefined}
            />
          </FormField>

          <FormField
            id="appliance-purchase-date"
            label="Purchase date"
            hint="Date only. Future dates are not accepted."
            error={errors.purchase_date}
          >
            <Input
              id="appliance-purchase-date"
              type="date"
              max={todayIsoDate()}
              value={values.purchase_date}
              onChange={(event) => update("purchase_date", event.target.value)}
              invalid={Boolean(errors.purchase_date)}
              disabled={submitting}
              aria-describedby={
                errors.purchase_date
                  ? "appliance-purchase-date-error"
                  : "appliance-purchase-date-hint"
              }
            />
          </FormField>
        </div>

        <FormField id="appliance-serial" label="Serial number" error={errors.serial_number}>
          <Input
            id="appliance-serial"
            placeholder="SN-DEMO-0001"
            value={values.serial_number}
            onChange={(event) => update("serial_number", event.target.value)}
            invalid={Boolean(errors.serial_number)}
            disabled={submitting}
            aria-describedby={errors.serial_number ? "appliance-serial-error" : undefined}
          />
        </FormField>

        <FormField
          id="appliance-notes"
          label="Notes"
          hint="Optional. Up to 2,000 characters."
          error={errors.notes}
        >
          <Textarea
            id="appliance-notes"
            rows={3}
            placeholder="Installation details, service notes, or anything useful."
            value={values.notes}
            onChange={(event) => update("notes", event.target.value)}
            invalid={Boolean(errors.notes)}
            disabled={submitting}
            aria-describedby={errors.notes ? "appliance-notes-error" : "appliance-notes-hint"}
          />
        </FormField>
      </form>
    </Dialog>
  );
}
