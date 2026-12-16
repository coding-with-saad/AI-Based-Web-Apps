import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogOut, ShieldCheck } from "lucide-react";

import { PageHeader } from "../components/layout/PageHeader";
import { Alert } from "../components/ui/Alert";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/Card";
import { FormField, Input } from "../components/ui/Input";
import { PasswordInput } from "../components/ui/PasswordInput";
import { useToast } from "../components/ui/Toast";
import { useAuth } from "../lib/auth/AuthContext";
import {
  apiFieldErrors,
  hasErrors,
  validateProfile,
} from "../lib/auth/validation";
import type { FieldErrors } from "../lib/auth/validation";

export function ProfilePage() {
  const { user, logout, updateProfile, isDemo } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.full_name ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
    }
  }, [user]);

  if (!user) {
    return null;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const wantsName = fullName.trim() !== user.full_name;
    const wantsPassword = Boolean(currentPassword || newPassword || confirmPassword);
    if (!wantsName && !wantsPassword) {
      setFormError("Change your name or enter a new password first.");
      return;
    }

    const nextErrors = validateProfile({
      full_name: fullName,
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: confirmPassword,
    });
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) {
      return;
    }

    setSubmitting(true);
    try {
      await updateProfile({
        ...(wantsName ? { full_name: fullName.trim() } : {}),
        ...(wantsPassword
          ? {
              current_password: currentPassword,
              new_password: newPassword,
            }
          : {}),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccessMessage("Your profile has been updated.");
      toast({
        title: "Profile updated",
        description: "Your account changes were saved.",
        variant: "success",
      });
    } catch (error) {
      const fieldErrors = apiFieldErrors(error, [
        "full_name",
        "current_password",
        "new_password",
      ]);
      if (hasErrors(fieldErrors)) {
        setErrors(fieldErrors);
      }
      setFormError(
        error instanceof Error
          ? error.message
          : "Unable to update your profile. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    logout();
    toast({
      title: "Signed out",
      description: "You have been signed out.",
      variant: "success",
    });
    navigate("/login", { replace: true });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="Profile"
        description="Manage your display name and password. Email changes are not available yet."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={user.role === "admin" ? "brand" : "neutral"}>
              {user.role === "admin" ? "Administrator" : "Member"}
            </Badge>
            {isDemo ? <Badge variant="warning">Demo account</Badge> : null}
          </div>
        }
      />

      {formError ? (
        <Alert variant="danger" title="Update failed">
          {formError}
        </Alert>
      ) : null}
      {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Personal details</CardTitle>
            <CardDescription>Used to personalize your workspace.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <FormField id="profile-name" label="Full name" required error={errors.full_name}>
                <Input
                  id="profile-name"
                  name="full_name"
                  autoComplete="name"
                  value={fullName}
                  onChange={(event) => {
                    setFullName(event.target.value);
                    setErrors((current) => ({ ...current, full_name: "" }));
                  }}
                  invalid={Boolean(errors.full_name)}
                  disabled={submitting}
                  aria-describedby={errors.full_name ? "profile-name-error" : undefined}
                />
              </FormField>

              <FormField
                id="profile-email"
                label="Email"
                hint="Email changes are not available in this MVP."
              >
                <Input
                  id="profile-email"
                  value={user.email}
                  readOnly
                  disabled
                  aria-describedby="profile-email-hint"
                />
              </FormField>

              <div className="flex flex-wrap gap-3">
                <Button type="submit" loading={submitting}>
                  {submitting ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Password</CardTitle>
            <CardDescription>
              Enter your current password only when setting a new one.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <FormField
                id="profile-current"
                label="Current password"
                error={errors.current_password}
              >
                <PasswordInput
                  id="profile-current"
                  autoComplete="current-password"
                  placeholder="Current password"
                  value={currentPassword}
                  onChange={(event) => {
                    setCurrentPassword(event.target.value);
                    setErrors((current) => ({ ...current, current_password: "" }));
                  }}
                  invalid={Boolean(errors.current_password)}
                  disabled={submitting}
                  aria-describedby={
                    errors.current_password ? "profile-current-error" : undefined
                  }
                  toggleLabel="current password"
                />
              </FormField>
              <FormField
                id="profile-new"
                label="New password"
                hint="At least 8 characters with a letter and a number."
                error={errors.new_password}
              >
                <PasswordInput
                  id="profile-new"
                  autoComplete="new-password"
                  placeholder="New password"
                  value={newPassword}
                  onChange={(event) => {
                    setNewPassword(event.target.value);
                    setErrors((current) => ({ ...current, new_password: "" }));
                  }}
                  invalid={Boolean(errors.new_password)}
                  disabled={submitting}
                  aria-describedby={
                    errors.new_password ? "profile-new-error" : "profile-new-hint"
                  }
                  toggleLabel="new password"
                />
              </FormField>
              <FormField
                id="profile-confirm"
                label="Confirm new password"
                error={errors.confirm_password}
              >
                <PasswordInput
                  id="profile-confirm"
                  autoComplete="new-password"
                  placeholder="Repeat the new password"
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    setErrors((current) => ({ ...current, confirm_password: "" }));
                  }}
                  invalid={Boolean(errors.confirm_password)}
                  disabled={submitting}
                  aria-describedby={
                    errors.confirm_password ? "profile-confirm-error" : undefined
                  }
                  toggleLabel="confirmation password"
                />
              </FormField>
              <p className="text-xs leading-5 text-muted">
                Saving a password change keeps your current session in memory. Other
                active sessions are not revoked by the current backend contract.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Session</CardTitle>
          <CardDescription>
            Access tokens are stored in memory only and are cleared on sign-out or a
            full page reload.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-ink-soft">
            <ShieldCheck aria-hidden="true" className="size-4 text-brand" />
            Signed in as <span className="font-medium">{user.email}</span>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/app"
              className="inline-flex h-10 items-center rounded-control border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft/40"
            >
              Back to dashboard
            </Link>
            <Button variant="danger" onClick={handleLogout}>
              <LogOut aria-hidden="true" className="size-4" />
              Sign out
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

