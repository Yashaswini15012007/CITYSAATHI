import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, Lock, Mail } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ErrorState } from "@/components/ErrorState";
import { BrandLogo } from "@/components/BrandLogo";
import { InputField } from "@/components/InputField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { AuthLayout } from "@/layouts/AuthLayout";
import { requestPasswordReset, resetPassword } from "@/services/authService";
import type { ApiError } from "@/types/api";

type AuthView = "login" | "forgot" | "reset";

export function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const fromState = (
    location.state as { from?: { pathname?: string; search?: string } } | null
  )?.from;
  const redirectTo = fromState?.pathname
    ? `${fromState.pathname}${fromState.search || ""}`
    : "/dashboard";

  const [view, setView] = useState<AuthView>("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [resetIdentifier, setResetIdentifier] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleLoginSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setServerError(null);
    const nextErrors: Record<string, string> = {};

    if (!identifier.trim() || identifier.trim().length < 3) {
      nextErrors.identifier = "Enter your registered email or mobile number.";
    }
    if (!password) {
      nextErrors.password = "Enter your password.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await login({ identifier: identifier.trim(), password });
      showToast({
        tone: "success",
        title: "Signed in",
        message: "Welcome back to CitySaathi.",
      });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const apiErr = err as ApiError;
      setServerError(apiErr.message || "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setServerError(null);
    if (!resetIdentifier.trim() || resetIdentifier.trim().length < 3) {
      setErrors({ resetIdentifier: "Enter your registered email or phone." });
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const res = await requestPasswordReset({
        identifier: resetIdentifier.trim(),
      });
      showToast({
        tone: "info",
        title: "Reset request submitted",
        message: res.message,
      });
      setView("reset");
    } catch (err) {
      setServerError((err as ApiError).message || "Could not process request.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setServerError(null);
    const nextErrors: Record<string, string> = {};

    if (resetToken.trim().length < 10) {
      nextErrors.resetToken = "Enter a valid password reset token.";
    }
    if (
      newPassword.length < 8 ||
      !/[A-Za-z]/.test(newPassword) ||
      !/\d/.test(newPassword)
    ) {
      nextErrors.newPassword =
        "Password must be at least 8 characters with letters and numbers.";
    }
    if (newPassword !== confirmNewPassword) {
      nextErrors.confirmNewPassword = "Passwords do not match.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const res = await resetPassword({
        token: resetToken.trim(),
        new_password: newPassword,
        confirm_password: confirmNewPassword,
      });
      showToast({
        tone: "success",
        title: "Password updated",
        message: res.message,
      });
      setView("login");
      setPassword("");
    } catch (err) {
      setServerError((err as ApiError).message || "Password reset failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
        {view === "login" && (
          <>
            <div className="flex items-center justify-between gap-2">
              <BrandLogo size="sm" />
              <StatusBadge label="Student Sign In" tone="info" />
            </div>
            <h1 className="mt-3 text-xl font-bold text-navy-900">Welcome back</h1>
            <p className="mt-1 text-sm text-slate-600">
              Sign in with your email or phone number to access your student workspace.
            </p>

            {serverError && (
              <div className="mt-4 space-y-2">
                <ErrorState title="Sign in failed" message={serverError} />
                {serverError.toLowerCase().includes("invalid email/phone or password") && (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                    New to this deployment or after a server restart?{" "}
                    <Link
                      to="/register"
                      className="font-semibold text-accent-700 underline underline-offset-2"
                    >
                      Create a student account first
                    </Link>{" "}
                    and sign in with that email or 10-digit phone number.
                  </p>
                )}
              </div>
            )}

            <form
              onSubmit={handleLoginSubmit}
              className="mt-6 space-y-4"
              noValidate
            >
              <InputField
                label="Email or phone number"
                placeholder="student@college.edu.in or 9876543210"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                leftIcon={<Mail className="h-4 w-4" />}
                error={errors.identifier}
              />

              <InputField
                label="Password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                leftIcon={<Lock className="h-4 w-4" />}
                error={errors.password}
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-navy-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                }
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setServerError(null);
                    setErrors({});
                    setView("forgot");
                  }}
                  className="text-xs font-semibold text-brand-600 hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              <PrimaryButton type="submit" fullWidth loading={submitting}>
                Sign In
              </PrimaryButton>
            </form>

            <p className="mt-5 text-center text-xs text-slate-600">
              New to CitySaathi?{" "}
              <Link
                to="/register"
                className="font-semibold text-brand-600 hover:underline"
              >
                Create student account
              </Link>
            </p>
          </>
        )}

        {view === "forgot" && (
          <>
            <StatusBadge label="Account Recovery" tone="warning" />
            <h1 className="mt-3 text-xl font-bold text-navy-900">
              Forgot your password?
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Enter your registered email or mobile number to initiate a reset.
            </p>

            {serverError && (
              <div className="mt-4">
                <ErrorState title="Request failed" message={serverError} />
              </div>
            )}

            <form
              onSubmit={handleForgotSubmit}
              className="mt-6 space-y-4"
              noValidate
            >
              <InputField
                label="Email or phone number"
                placeholder="student@college.edu.in or 9876543210"
                value={resetIdentifier}
                onChange={(e) => setResetIdentifier(e.target.value)}
                leftIcon={<Mail className="h-4 w-4" />}
                error={errors.resetIdentifier}
              />

              <PrimaryButton type="submit" fullWidth loading={submitting}>
                Request Password Reset
              </PrimaryButton>
              <SecondaryButton
                fullWidth
                onClick={() => {
                  setServerError(null);
                  setView("reset");
                }}
              >
                I already have a reset token
              </SecondaryButton>
            </form>

            <button
              type="button"
              onClick={() => {
                setServerError(null);
                setView("login");
              }}
              className="mt-4 block w-full text-center text-xs font-semibold text-brand-600 hover:underline"
            >
              Back to Sign In
            </button>
          </>
        )}

        {view === "reset" && (
          <>
            <StatusBadge label="Set New Password" tone="info" />
            <h1 className="mt-3 text-xl font-bold text-navy-900">
              Reset your password
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Paste your reset token and choose a strong new password.
            </p>

            {serverError && (
              <div className="mt-4">
                <ErrorState title="Reset failed" message={serverError} />
              </div>
            )}

            <form
              onSubmit={handleResetSubmit}
              className="mt-6 space-y-4"
              noValidate
            >
              <InputField
                label="Reset token"
                placeholder="Paste reset token"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                leftIcon={<KeyRound className="h-4 w-4" />}
                error={errors.resetToken}
              />
              <InputField
                label="New password"
                type="password"
                placeholder="Min 8 chars, letters + numbers"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                leftIcon={<Lock className="h-4 w-4" />}
                error={errors.newPassword}
              />
              <InputField
                label="Confirm new password"
                type="password"
                placeholder="Re-enter new password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                leftIcon={<Lock className="h-4 w-4" />}
                error={errors.confirmNewPassword}
              />
              <PrimaryButton type="submit" fullWidth loading={submitting}>
                Update Password
              </PrimaryButton>
            </form>

            <button
              type="button"
              onClick={() => {
                setServerError(null);
                setView("login");
              }}
              className="mt-4 block w-full text-center text-xs font-semibold text-brand-600 hover:underline"
            >
              Back to Sign In
            </button>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
