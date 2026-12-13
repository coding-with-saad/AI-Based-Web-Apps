import { useEffect, useId, useState } from "react";
import type { FormEvent } from "react";

import { ApiError } from "../../lib/api/client";
import { warrantiesApi } from "../../lib/api/endpoints";
import type { Appliance, Warranty } from "../../lib/api/types";
import { addDaysIsoDate, todayIsoDate } from "../../lib/utils/date";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { FormField, Input, Select, Textarea } from "../ui/Input";
import { useToast } from "../ui/Toast";

type FieldErrors = Record<string, string>;

interface FormValues {
  provider_name: string;
  policy_number: string;
  coverage_summary: string;
  starts_on: string;
  expires_on: string;
  appliance_id: string;
}

function defaultExpiry(start: string): string {
  return addDaysIsoDate(start, 365);
}

function valuesFrom(warranty?: Warranty | null): FormValues {
  const today = todayIsoDate();
  return {
    provider_name: warranty?.provider_name ?? "",
    policy_number: warranty?.policy_number ?? "",
    coverage_summary: warranty?.coverage_summary ?? "",
    starts_on: warranty?.starts_on ?? today,
    expires_on: warranty?.expires_on ?? defaultExpiry(today),
    appliance_id: warranty?.appliance_id ?? "",
  };
}

function optional(value: string): string | null {
  const cleaned = value.trim();
  return cleaned ? cleaned : null;
}

function validate(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  const provider = values.provider_name.trim();
  if (!provider) {
    errors.provider_name = "Enter the warranty provider.";
  } else if (provider.length > 120) {
    errors.provider_name = "Provider must be 120 characters or fewer.";
  }

  if (values.policy_number.length > 120) {
    errors.policy_number = "Policy number must be 120 characters or fewer.";
  }
  if (values.coverage_summary.length > 2000) {
    errors.coverage_summary = "Coverage summary must be 2,000 characters or fewer.";
  }
  if (!values.starts_on) {
    errors.starts_on = "Choose a coverage start date.";
  }
  if (!values.expires_on) {
    errors.expires_on = "Choose a coverage end date.";
  }
  if (
    values.starts_on &&
    values.expires_on &&
    values.expires_on < values.starts_on
  ) {
    errors.expires_on = "End date must be on or after the start date.";
  }
  return errors;
}

export interface WarrantyFormDialogProps {
  open: boolean;
  onClose: () => void;
  warranty?: Warranty | null;
  appliances: Appliance[];
  onSaved: (warranty: Warranty, created: boolean) => void;
}

export function WarrantyFormDialog({
  open,
  onClose,
  warranty,
  appliances,
  onSaved,
}: WarrantyFormDialogProps) {
  const { toast } = useToast();
  const formId = useId();
  const editing = Boolean(warranty);
  const [values, setValues] = useState<FormValues>(() => valuesFrom(warranty));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setValues(valuesFrom(warranty));
      setErrors({});
      setFormError(null);
      setSubmitting(false);
    }
  }, [open, warranty]);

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
      provider_name: values.provider_name.trim(),
      policy_number: optional(values.policy_number),
      coverage_summary: optional(values.coverage_summary),
      starts_on: values.starts_on,
      expires_on: values.expires_on,
      appliance_id: values.appliance_id || null,
    };

    setSubmitting(true);
    try {
      const saved =
        editing && warranty
          ? await warrantiesApi.update(warranty.id, payload)
          : await warrantiesApi.create(payload);
      toast({
        title: editing ? "Warranty updated" : "Warranty added",
        description: `${saved.provider_name} coverage was saved.`,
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
        setFormError("Unable to save this warranty. Please try again.");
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
      title={editing ? "Edit warranty" : "Add warranty"}
      description={
        editing
          ? "Update coverage details. The status badge is derived from these dates."
          : "Record coverage dates and provider details. Document uploads are not available."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={submitting}>
            {submitting ? "Saving…" : editing ? "Save changes" : "Add warranty"}
          </Button>
        </>
      }
    >
      <form id={formId} className="space-y-4" onSubmit={handleSubmit} noValidate>
        {formError ? (
          <Alert variant="danger" title="Could not save warranty">
            {formError}
          </Alert>
        ) : null}

        <FormField
          id="warranty-provider"
          label="Provider"
          required
          error={errors.provider_name}
        >
          <Input
            id="warranty-provider"
            autoFocus
            placeholder="Example Warranty Co."
            value={values.provider_name}
            onChange={(event) => update("provider_name", event.target.value)}
            invalid={Boolean(errors.provider_name)}
            disabled={submitting}
            aria-describedby={
              errors.provider_name ? "warranty-provider-error" : undefined
            }
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="warranty-policy"
            label="Policy number"
            error={errors.policy_number}
          >
            <Input
              id="warranty-policy"
              placeholder="POL-1001"
              value={values.policy_number}
              onChange={(event) => update("policy_number", event.target.value)}
              invalid={Boolean(errors.policy_number)}
              disabled={submitting}
              aria-describedby={
                errors.policy_number ? "warranty-policy-error" : undefined
              }
            />
          </FormField>

          <FormField id="warranty-appliance" label="Appliance">
            <Select
              id="warranty-appliance"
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
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="warranty-starts-on"
            label="Coverage starts"
            required
            error={errors.starts_on}
          >
            <Input
              id="warranty-starts-on"
              type="date"
              value={values.starts_on}
              onChange={(event) => update("starts_on", event.target.value)}
              invalid={Boolean(errors.starts_on)}
              disabled={submitting}
              aria-describedby={
                errors.starts_on ? "warranty-starts-on-error" : undefined
              }
            />
          </FormField>

          <FormField
            id="warranty-expires-on"
            label="Coverage ends"
            required
            error={errors.expires_on}
          >
            <Input
              id="warranty-expires-on"
              type="date"
              value={values.expires_on}
              onChange={(event) => update("expires_on", event.target.value)}
              invalid={Boolean(errors.expires_on)}
              disabled={submitting}
              aria-describedby={
                errors.expires_on ? "warranty-expires-on-error" : undefined
              }
            />
          </FormField>
        </div>

        <FormField
          id="warranty-coverage"
          label="Coverage summary"
          hint="Optional. Up to 2,000 characters."
          error={errors.coverage_summary}
        >
          <Textarea
            id="warranty-coverage"
            rows={3}
            placeholder="What does the policy cover?"
            value={values.coverage_summary}
            onChange={(event) => update("coverage_summary", event.target.value)}
            invalid={Boolean(errors.coverage_summary)}
            disabled={submitting}
            aria-describedby={
              errors.coverage_summary
                ? "warranty-coverage-error"
                : "warranty-coverage-hint"
            }
          />
        </FormField>

        <p className="rounded-control bg-surface-muted px-3 py-2 text-xs leading-5 text-muted">
          Document uploads are not available. Only warranty details and dates are
          stored; no file is uploaded or downloaded.
        </p>
      </form>
    </Dialog>
  );
}
