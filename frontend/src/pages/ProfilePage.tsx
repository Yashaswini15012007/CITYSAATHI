import { useEffect, useState, type FormEvent } from "react";
import { Building2, Languages, MapPin, Phone, User } from "lucide-react";
import { ErrorState } from "@/components/ErrorState";
import { InputField } from "@/components/InputField";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import type { ApiError } from "@/types/api";

const LANGUAGES = [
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

export function ProfilePage() {
  const { user, profile, refreshProfile, updateProfile } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phone_number || "");
  const [college, setCollege] = useState(profile?.college || "");
  const [homeState, setHomeState] = useState(profile?.home_state || "");
  const [preferredLanguage, setPreferredLanguage] = useState(
    profile?.preferred_language || "Hindi"
  );
  const [targetCity, setTargetCity] = useState(profile?.target_city || "Chennai");

  const [loadingInitial, setLoadingInitial] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingInitial(true);
    refreshProfile()
      .catch(() => {
        // Session guard handles unauthenticated state; keep current fields if transient error
      })
      .finally(() => {
        if (active) setLoadingInitial(false);
      });
    return () => {
      active = false;
    };
  }, [refreshProfile]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name);
      setCollege(profile.college);
      setHomeState(profile.home_state);
      setPreferredLanguage(profile.preferred_language);
      setTargetCity(profile.target_city);
    }
    if (user) {
      setPhoneNumber(user.phone_number);
    }
  }, [profile, user]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);
    const nextErrors: Record<string, string> = {};

    if (fullName.trim().length < 2) {
      nextErrors.full_name = "Full name must be at least 2 characters.";
    }
    const cleanPhone = phoneNumber.replace(/[\s\-()]+/g, "").trim();
    if (cleanPhone && !/^(\+91|91)?[6-9]\d{9}$/.test(cleanPhone)) {
      nextErrors.phone_number = "Enter a valid 10-digit Indian mobile number.";
    }
    if (college.trim().length < 2) {
      nextErrors.college = "College is required.";
    }
    if (homeState.trim().length < 2) {
      nextErrors.home_state = "Home state is required.";
    }
    if (!preferredLanguage.trim()) {
      nextErrors.preferred_language = "Preferred language is required.";
    }
    if (targetCity.trim().length < 2) {
      nextErrors.target_city = "Target city must be at least 2 characters.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      await updateProfile({
        full_name: fullName.trim(),
        phone_number: phoneNumber.trim() || undefined,
        college: college.trim(),
        home_state: homeState.trim(),
        preferred_language: preferredLanguage,
        target_city: targetCity.trim() || "Chennai",
      });
      showToast({
        tone: "success",
        title: "Profile saved",
        message: "Your student profile changes are saved to the database.",
      });
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr.fieldErrors) {
        setErrors((prev) => ({ ...prev, ...apiErr.fieldErrors }));
      }
      setServerError(apiErr.message || "Unable to update profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <StatusBadge label="Student Space · Profile" tone="info" />
          <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
            Student Profile
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage your verified student details and Chennai travel preferences.
          </p>
        </div>
        {loadingInitial && <LoadingIndicator inline label="Syncing profile..." />}
      </div>

      {serverError && (
        <ErrorState title="Could not save profile" message={serverError} />
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-50 text-accent-700">
            <User className="h-7 w-7" />
          </div>
          <h2 className="mt-4 break-words text-base font-semibold text-navy-900">
            {profile?.full_name || "Student"}
          </h2>
          <p className="mt-0.5 break-all text-xs text-slate-600">{user?.email}</p>
          <p className="mt-0.5 text-xs text-slate-500">{user?.phone_number}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <StatusBadge
              label={`Target City: ${profile?.target_city || "Chennai"}`}
              tone="success"
              withDot
            />
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft lg:col-span-2"
          noValidate
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              leftIcon={<User className="h-4 w-4" />}
              error={errors.full_name}
            />
            <InputField
              label="Phone Number"
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              leftIcon={<Phone className="h-4 w-4" />}
              error={errors.phone_number}
            />
          </div>

          <InputField
            label="College / Hostel"
            value={college}
            onChange={(e) => setCollege(e.target.value)}
            leftIcon={<Building2 className="h-4 w-4" />}
            error={errors.college}
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <InputField
              label="Home State"
              value={homeState}
              onChange={(e) => setHomeState(e.target.value)}
              leftIcon={<MapPin className="h-4 w-4" />}
              error={errors.home_state}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="profile-language"
                className="block text-sm font-medium text-navy-800"
              >
                Preferred Language
              </label>
              <div className="relative flex items-center">
                <Languages className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400" />
                <select
                  id="profile-language"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <InputField
              label="Target City"
              value={targetCity}
              onChange={(e) => setTargetCity(e.target.value)}
              leftIcon={<MapPin className="h-4 w-4" />}
              error={errors.target_city}
            />
          </div>

          <PrimaryButton type="submit" loading={saving}>
            Save Profile Changes
          </PrimaryButton>
        </form>
      </div>
    </div>
  );
}
