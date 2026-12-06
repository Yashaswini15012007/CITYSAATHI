import { useState, type FormEvent } from "react";
import {
  Building2,
  Eye,
  EyeOff,
  Languages,
  Lock,
  Mail,
  MapPin,
  Phone,
  User,
} from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ErrorState } from "@/components/ErrorState";
import { BrandLogo } from "@/components/BrandLogo";
import { InputField } from "@/components/InputField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { AuthLayout } from "@/layouts/AuthLayout";
import type { ApiError } from "@/types/api";

const PREFERRED_LANGUAGES = [
  "Hindi",
  "English",
  "Telugu",
  "Malayalam",
  "Kannada",
  "Bengali",
  "Marathi",
  "Odia",
  "Tamil",
  "Other",
];

const PHONE_REGEX = /^(\+91|91)?[6-9]\d{9}$/;

export function RegisterPage() {
  const { register, isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [college, setCollege] = useState("");
  const [homeState, setHomeState] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState("Hindi");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setServerError(null);
    const nextErrors: Record<string, string> = {};

    const cleanPhone = phoneNumber.replace(/[\s\-()]+/g, "");
    if (fullName.trim().length < 2) {
      nextErrors.full_name = "Full name must be at least 2 characters.";
    }
    if (!email.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!PHONE_REGEX.test(cleanPhone)) {
      nextErrors.phone_number =
        "Enter a valid 10-digit mobile number (e.g., 9876543210).";
    }
    if (college.trim().length < 2) {
      nextErrors.college = "Enter your college or campus name.";
    }
    if (homeState.trim().length < 2) {
      nextErrors.home_state = "Enter your home state.";
    }
    if (!preferredLanguage.trim()) {
      nextErrors.preferred_language = "Select your preferred language.";
    }
    if (
      password.length < 8 ||
      !/[A-Za-z]/.test(password) ||
      !/\d/.test(password)
    ) {
      nextErrors.password =
        "Password must be at least 8 characters with letters and numbers.";
    }
    if (password !== confirmPassword) {
      nextErrors.confirm_password = "Passwords do not match.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await register({
        full_name: fullName.trim(),
        email: email.trim(),
        phone_number: cleanPhone,
        password,
        confirm_password: confirmPassword,
        college: college.trim(),
        home_state: homeState.trim(),
        preferred_language: preferredLanguage,
      });
      showToast({
        tone: "success",
        title: "Welcome to CitySaathi",
        message: "Your student account has been created.",
      });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.fieldErrors) {
        setErrors((prev) => ({ ...prev, ...apiErr.fieldErrors }));
      }
      setServerError(apiErr.message || "Unable to complete registration.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
        <div className="flex items-center justify-between gap-2">
          <BrandLogo size="sm" />
          <StatusBadge label="First-Year Student Onboarding" tone="warning" />
        </div>
        <h1 className="mt-3 text-xl font-bold text-navy-900">
          Create your student profile
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Register once to sync your campus routes, saved stops, and language preferences.
        </p>

        {serverError && (
          <div className="mt-4">
            <ErrorState title="Registration failed" message={serverError} />
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <InputField
            label="Full name"
            placeholder="e.g., Aarav Sharma"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            leftIcon={<User className="h-4 w-4" />}
            error={errors.full_name}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Email address"
              type="email"
              placeholder="student@college.edu.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              leftIcon={<Mail className="h-4 w-4" />}
              error={errors.email}
            />
            <InputField
              label="Phone number"
              type="tel"
              placeholder="9876543210"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              leftIcon={<Phone className="h-4 w-4" />}
              error={errors.phone_number}
            />
          </div>

          <InputField
            label="College / Campus"
            placeholder="e.g., Anna University, Guindy"
            value={college}
            onChange={(e) => setCollege(e.target.value)}
            leftIcon={<Building2 className="h-4 w-4" />}
            error={errors.college}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Home state"
              placeholder="e.g., Bihar, Odisha"
              value={homeState}
              onChange={(e) => setHomeState(e.target.value)}
              leftIcon={<MapPin className="h-4 w-4" />}
              error={errors.home_state}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="preferred-language"
                className="block text-sm font-medium text-navy-800"
              >
                Preferred language
              </label>
              <div className="relative flex items-center">
                <Languages className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400" />
                <select
                  id="preferred-language"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
                >
                  {PREFERRED_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
              {errors.preferred_language && (
                <p className="text-xs font-medium text-rose-600">
                  {errors.preferred_language}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Password"
              type={showPassword ? "text" : "password"}
              placeholder="Min 8 chars, letters + numbers"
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

            <InputField
              label="Confirm password"
              type={showPassword ? "text" : "password"}
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              leftIcon={<Lock className="h-4 w-4" />}
              error={errors.confirm_password}
            />
          </div>

          <PrimaryButton type="submit" fullWidth loading={submitting}>
            Create Student Account
          </PrimaryButton>
        </form>

        <p className="mt-5 text-center text-xs text-slate-600">
          Already registered?{" "}
          <Link to="/login" className="font-semibold text-brand-600 hover:underline">
            Sign in instead
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
