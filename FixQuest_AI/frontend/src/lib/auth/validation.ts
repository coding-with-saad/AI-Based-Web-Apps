import { ApiError } from "../api/client";

export type FieldErrors = Record<string, string>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value: string): string | undefined {
  const email = value.trim();
  if (!email) {
    return "Enter your email address.";
  }
  if (!EMAIL_PATTERN.test(email)) {
    return "Enter a valid email address.";
  }
  return undefined;
}

export function validateLogin(input: { email: string; password: string }): FieldErrors {
  const errors: FieldErrors = {};
  const emailError = validateEmail(input.email);
  if (emailError) {
    errors.email = emailError;
  }
  if (!input.password) {
    errors.password = "Enter your password.";
  }
  return errors;
}

export function validateRegistration(input: {
  full_name: string;
  email: string;
  password: string;
  confirm_password: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  const name = input.full_name.trim();
  if (!name) {
    errors.full_name = "Enter your full name.";
  } else if (name.length > 120) {
    errors.full_name = "Full name must be 120 characters or fewer.";
  }

  const emailError = validateEmail(input.email);
  if (emailError) {
    errors.email = emailError;
  }

  const password = input.password;
  if (password.length < 8 || password.length > 128) {
    errors.password = "Password must be 8 to 128 characters long.";
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = "Password must include at least one letter and one number.";
  }

  if (!input.confirm_password) {
    errors.confirm_password = "Confirm your password.";
  } else if (input.confirm_password !== password) {
    errors.confirm_password = "Passwords do not match.";
  }

  return errors;
}

export function validateProfile(input: {
  full_name: string;
  current_password: string;
  new_password: string;
  confirm_password: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  const name = input.full_name.trim();
  if (!name) {
    errors.full_name = "Full name cannot be blank.";
  } else if (name.length > 120) {
    errors.full_name = "Full name must be 120 characters or fewer.";
  }

  const changingPassword = Boolean(input.new_password || input.confirm_password);
  if (changingPassword) {
    if (!input.current_password) {
      errors.current_password = "Enter your current password.";
    }
    if (input.new_password.length < 8 || input.new_password.length > 128) {
      errors.new_password = "New password must be 8 to 128 characters long.";
    } else if (
      !/[A-Za-z]/.test(input.new_password) ||
      !/\d/.test(input.new_password)
    ) {
      errors.new_password =
        "New password must include at least one letter and one number.";
    }
    if (!input.confirm_password) {
      errors.confirm_password = "Confirm the new password.";
    } else if (input.confirm_password !== input.new_password) {
      errors.confirm_password = "Passwords do not match.";
    }
  }

  return errors;
}

/** Map backend `details[].field` entries onto known form fields. */
export function apiFieldErrors(
  error: unknown,
  allowedFields: readonly string[],
): FieldErrors {
  if (!(error instanceof ApiError)) {
    return {};
  }
  const errors: FieldErrors = {};
  for (const detail of error.details) {
    if (allowedFields.includes(detail.field) && !errors[detail.field]) {
      errors[detail.field] = detail.message;
    }
  }
  return errors;
}

export function hasErrors(errors: FieldErrors): boolean {
  return Object.keys(errors).length > 0;
}
