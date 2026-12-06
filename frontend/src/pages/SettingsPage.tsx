import { useState } from "react";
import { ErrorState } from "@/components/ErrorState";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { useAppContext } from "@/hooks/useAppContext";
import { useHealthCheck } from "@/hooks/useHealthCheck";
import { useToast } from "@/hooks/useToast";

const PREFERENCES_STORAGE_KEY = "citysaathi_preferences";

function loadSavedPreferences(): { fareAlerts: boolean; tamilPhonetics: boolean } {
  try {
    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return { fareAlerts: true, tamilPhonetics: true };
    const parsed = JSON.parse(raw) as Partial<{
      fareAlerts: boolean;
      tamilPhonetics: boolean;
    }>;
    return {
      fareAlerts: parsed.fareAlerts ?? true,
      tamilPhonetics: parsed.tamilPhonetics ?? true,
    };
  } catch {
    return { fareAlerts: true, tamilPhonetics: true };
  }
}

export function SettingsPage() {
  const { activeCity, setActiveCity } = useAppContext();
  const { data: health, loading, error, refresh } = useHealthCheck();
  const { showToast } = useToast();
  const [fareAlerts, setFareAlerts] = useState(() => loadSavedPreferences().fareAlerts);
  const [tamilPhonetics, setTamilPhonetics] = useState(
    () => loadSavedPreferences().tamilPhonetics
  );

  return (
    <div className="space-y-6">
      <div>
        <StatusBadge label="Student Space · Settings" tone="neutral" />
        <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
          App &amp; Travel Preferences
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Configure active city defaults, language card display, and inspect backend health.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <h2 className="text-base font-semibold text-navy-900">Regional &amp; UI Settings</h2>

          <div className="space-y-1.5">
            <label
              htmlFor="active-city-select"
              className="block text-sm font-medium text-navy-800"
            >
              Active City
            </label>
            <select
              id="active-city-select"
              value={activeCity}
              onChange={(e) => setActiveCity(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
            >
              <option value="Chennai">Chennai (Primary)</option>
            </select>
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5">
            <span className="text-sm font-medium text-navy-800">
              Show overcharge hotspot warnings
            </span>
            <input
              type="checkbox"
              checked={fareAlerts}
              onChange={(e) => setFareAlerts(e.target.checked)}
              className="h-4 w-4 accent-accent-600"
            />
          </label>

          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5">
            <span className="text-sm font-medium text-navy-800">
              Enable English phonetic pronunciation in TALK
            </span>
            <input
              type="checkbox"
              checked={tamilPhonetics}
              onChange={(e) => setTamilPhonetics(e.target.checked)}
              className="h-4 w-4 accent-accent-600"
            />
          </label>

          <PrimaryButton
            onClick={() => {
              try {
                localStorage.setItem(
                  PREFERENCES_STORAGE_KEY,
                  JSON.stringify({ fareAlerts, tamilPhonetics })
                );
              } catch {
                // Ignore storage quota errors in restricted browsers
              }
              showToast({
                tone: "success",
                title: "UI preferences saved",
                message: "Preferences saved on this device.",
              });
            }}
          >
            Apply UI Preferences
          </PrimaryButton>
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-navy-900">
              Backend Connectivity (/api/health)
            </h2>
            <SecondaryButton
              className="min-h-[34px] px-3 py-1 text-xs"
              onClick={refresh}
            >
              Re-check API
            </SecondaryButton>
          </div>
          {loading ? (
            <LoadingIndicator label="Connecting to FastAPI backend..." />
          ) : error ? (
            <ErrorState
              title="Backend API unreachable"
              message={error}
              onRetry={refresh}
            />
          ) : (
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-sm">
              <p className="font-semibold text-emerald-800">
                {health?.application_name} &middot; {health?.status}
              </p>
              <p className="text-xs text-emerald-700">
                API Version: {health?.api_version} &middot; Database:{" "}
                {health?.database_status ?? "unknown"}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
