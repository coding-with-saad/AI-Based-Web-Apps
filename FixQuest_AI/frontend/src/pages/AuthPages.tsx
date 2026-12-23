import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, LockKeyhole } from "lucide-react";

import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/Card";
import { FormField, Input } from "../components/ui/Input";
import { PasswordInput } from "../components/ui/PasswordInput";
import { useToast } from "../components/ui/Toast";
import { ApiError } from "../lib/api/client";
import { useAuth } from "../lib/auth/AuthContext";
import { firebaseSendPasswordReset } from "../lib/auth/firebaseAuth";
import { getAuthMode, getFirebaseConfigError, isFirebaseAuthEnabled } from "../lib/firebase/config";
import {
  apiFieldErrors,
  hasErrors,
  validateLogin,
  validateRegistration,
} from "../lib/auth/validation";
import type { FieldErrors } from "../lib/auth/validation";

function AuthFrame({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 sm:px-6 sm:py-16 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
      <div className="hidden space-y-5 lg:block">
        <span className="grid size-12 place-items-center rounded-card bg-brand-soft text-brand">
          <LockKeyhole aria-hidden="true" className="size-6" />
        </span>
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">
            Secure by design
          </p>
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-ink">
            Your home records stay yours.
          </h2>
          <p className="max-w-md text-sm leading-6 text-muted">
            The backend enforces authorization on every request. Access tokens are
            kept in memory only — never in localStorage — and server secrets never
            reach the browser.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {children}
          <div className="text-sm text-muted">{footer}</div>
        </CardContent>
      </Card>
    </div>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

export function LoginPage() {
  const { login } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: unknown } | null)?.from;
  const destination =
    typeof from === "string" && from.startsWith("/app") ? from : "/app";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const configError = getFirebaseConfigError();
  const firebaseEnabled = isFirebaseAuthEnabled();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const nextErrors = validateLogin({ email, password });
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) {
      return;
    }

    setSubmitting(true);
    try {
      const user = await login({ email, password });
      toast({
        title: "Signed in",
        description: `Welcome back, ${user.full_name}.`,
        variant: "success",
      });
      navigate(destination, { replace: true });
    } catch (error) {
      const fieldErrors = apiFieldErrors(error, ["email", "password"]);
      if (hasErrors(fieldErrors)) {
        setErrors(fieldErrors);
      }
      setFormError(errorMessage(error, "Unable to sign in. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame
      title="Welcome back"
      description="Sign in to reach your appliances, maintenance plan, and records."
      footer={
        <>
          New to FixQuest AI?{" "}
          <Link to="/register" className="font-medium text-brand hover:text-brand-strong">
            Create an account
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {configError ? (
          <Alert variant="danger" title="Sign-in is not configured">
            {configError}
          </Alert>
        ) : null}
        {formError ? (
          <Alert variant="danger" title="Sign-in failed">
            {formError}
          </Alert>
        ) : null}

        <FormField id="login-email" label="Email" required error={errors.email}>
          <Input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            autoFocus
            placeholder="you@example.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setErrors((current) => ({ ...current, email: "" }));
            }}
            invalid={Boolean(errors.email)}
            disabled={submitting}
            aria-describedby={errors.email ? "login-email-error" : undefined}
          />
        </FormField>

        <FormField id="login-password" label="Password" required error={errors.password}>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setErrors((current) => ({ ...current, password: "" }));
            }}
            invalid={Boolean(errors.password)}
            disabled={submitting}
            aria-describedby={errors.password ? "login-password-error" : undefined}
            toggleLabel="password"
          />
        </FormField>

        <Button type="submit" className="w-full" loading={submitting}>
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
        {firebaseEnabled ? (
          <div className="text-right">
            <Link
              to="/forgot-password"
              className="text-sm font-medium text-brand hover:text-brand-strong"
            >
              Forgot password?
            </Link>
          </div>
        ) : null}
        <p className="text-xs leading-5 text-muted">
          {firebaseEnabled
            ? getAuthMode() === "dual"
              ? "Firebase sign-ins are remembered on this device across page reloads until you sign out; legacy fallback sessions end when the page is reloaded. API access tokens are held in memory only."
              : "Firebase keeps you signed in on this device across page reloads until you sign out. API access tokens are held in memory only."
            : "For security, this session is kept in memory and ends when the page is reloaded or you sign out."}
        </p>
      </form>

      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to overview
      </Link>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const configError = getFirebaseConfigError();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const nextErrors = validateRegistration({
      full_name: fullName,
      email,
      password,
      confirm_password: confirmPassword,
    });
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) {
      return;
    }

    setSubmitting(true);
    try {
      const user = await register({
        email,
        password,
        full_name: fullName,
      });
      toast({
        title: "Account created",
        description: `Welcome to FixQuest AI, ${user.full_name}.`,
        variant: "success",
      });
      navigate("/app", { replace: true });
    } catch (error) {
      const fieldErrors = apiFieldErrors(error, [
        "full_name",
        "email",
        "password",
      ]);
      if (hasErrors(fieldErrors)) {
        setErrors(fieldErrors);
      }
      setFormError(
        errorMessage(error, "Unable to create your account. Please try again."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame
      title="Create your account"
      description="Set up a private workspace for your home appliance records."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-brand hover:text-brand-strong">
            Sign in
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {configError ? (
          <Alert variant="danger" title="Registration is not configured">
            {configError}
          </Alert>
        ) : null}
        {formError ? (
          <Alert variant="danger" title="Registration issue">
            {formError}
          </Alert>
        ) : null}

        <FormField
          id="register-name"
          label="Full name"
          required
          error={errors.full_name}
        >
          <Input
            id="register-name"
            name="full_name"
            autoComplete="name"
            placeholder="Alex Example"
            value={fullName}
            onChange={(event) => {
              setFullName(event.target.value);
              setErrors((current) => ({ ...current, full_name: "" }));
            }}
            invalid={Boolean(errors.full_name)}
            disabled={submitting}
            aria-describedby={errors.full_name ? "register-name-error" : undefined}
          />
        </FormField>

        <FormField id="register-email" label="Email" required error={errors.email}>
          <Input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setErrors((current) => ({ ...current, email: "" }));
            }}
            invalid={Boolean(errors.email)}
            disabled={submitting}
            aria-describedby={errors.email ? "register-email-error" : undefined}
          />
        </FormField>

        <FormField
          id="register-password"
          label="Password"
          hint="At least 8 characters with a letter and a number."
          required
          error={errors.password}
        >
          <PasswordInput
            id="register-password"
            name="password"
            autoComplete="new-password"
            placeholder="Create a password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setErrors((current) => ({ ...current, password: "" }));
            }}
            invalid={Boolean(errors.password)}
            disabled={submitting}
            aria-describedby={
              errors.password
                ? "register-password-error"
                : "register-password-hint"
            }
            toggleLabel="password"
          />
        </FormField>

        <FormField
          id="register-confirm"
          label="Confirm password"
          required
          error={errors.confirm_password}
        >
          <PasswordInput
            id="register-confirm"
            name="confirm_password"
            autoComplete="new-password"
            placeholder="Repeat your password"
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              setErrors((current) => ({ ...current, confirm_password: "" }));
            }}
            invalid={Boolean(errors.confirm_password)}
            disabled={submitting}
            aria-describedby={
              errors.confirm_password ? "register-confirm-error" : undefined
            }
            toggleLabel="confirmation password"
          />
        </FormField>

        <Button type="submit" className="w-full" loading={submitting}>
          {submitting ? "Creating account…" : "Create account"}
        </Button>
      </form>

      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to overview
      </Link>
    </AuthFrame>
  );
}

export function ForgotPasswordPage() {
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const enabled = isFirebaseAuthEnabled();
  const configError = getFirebaseConfigError();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setSent(false);

    const trimmed = email.trim();
    if (!trimmed) {
      setError("Enter your email address.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("Enter a valid email address.");
      return;
    }
    setError(null);

    if (!enabled) {
      setFormError(
        configError ??
          "Password reset is available once Firebase Authentication is configured.",
      );
      return;
    }

    setSubmitting(true);
    try {
      await firebaseSendPasswordReset(trimmed);
      setSent(true);
      toast({
        title: "Reset email sent",
        description: "Check your inbox for the password reset link.",
        variant: "success",
      });
    } catch (authError) {
      setFormError(
        errorMessage(
          authError,
          "Unable to send the reset email. Please try again.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthFrame
      title="Reset your password"
      description="We will email you a secure link to choose a new password."
      footer={
        <>
          Remembered it?{" "}
          <Link to="/login" className="font-medium text-brand hover:text-brand-strong">
            Back to sign in
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {configError ? (
          <Alert variant="danger" title="Password reset is not configured">
            {configError}
          </Alert>
        ) : null}
        {formError ? (
          <Alert variant="danger" title="Reset email failed">
            {formError}
          </Alert>
        ) : null}
        {sent ? (
          <Alert variant="success" title="Check your email">
            If an account exists for {email.trim()}, a reset link is on its way.
          </Alert>
        ) : null}

        <FormField id="reset-email" label="Email" required error={error ?? undefined}>
          <Input
            id="reset-email"
            name="email"
            type="email"
            autoComplete="email"
            autoFocus
            placeholder="you@example.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(null);
            }}
            invalid={Boolean(error)}
            disabled={submitting}
          />
        </FormField>

        <Button type="submit" className="w-full" loading={submitting}>
          {submitting ? "Sending…" : "Send reset link"}
        </Button>
        <p className="text-xs leading-5 text-muted">
          For privacy, the confirmation message is the same whether or not an
          account exists.
        </p>
      </form>

      <Link
        to="/login"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to sign in
      </Link>
    </AuthFrame>
  );
}
