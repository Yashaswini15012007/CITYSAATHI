import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { ErrorState } from "@/components/ErrorState";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { MapContainer } from "@/components/MapContainer";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { fetchPublicParentTracking } from "@/services/trackingService";
import type { ApiError, PublicParentTrackingData } from "@/types/api";

export function PublicParentTrackPage() {
  const { shareToken = "" } = useParams<{ shareToken: string }>();
  const [data, setData] = useState<PublicParentTrackingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPublicStatus = useCallback(async () => {
    if (!shareToken) {
      setError("Missing tracking token.");
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const view = await fetchPublicParentTracking(shareToken);
      setData(view);
    } catch (err) {
      setData(null);
      setError(
        (err as ApiError).message ||
          "This parent tracking link is invalid, stopped, or expired."
      );
    } finally {
      setLoading(false);
    }
  }, [shareToken]);

  useEffect(() => {
    loadPublicStatus();
    const intervalId = window.setInterval(loadPublicStatus, 15000);
    return () => window.clearInterval(intervalId);
  }, [loadPublicStatus]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-navy-800">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/">
            <BrandLogo subtitle="Parent Arrival Buddy · Read-Only View" />
          </Link>

          <SecondaryButton
            onClick={loadPublicStatus}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </SecondaryButton>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-4 py-6 sm:px-6">
        {loading ? (
          <LoadingIndicator label="Loading shared arrival status..." />
        ) : error || !data ? (
          <ErrorState
            title="Tracking link unavailable"
            message={error || "Link expired or stopped."}
            onRetry={loadPublicStatus}
          />
        ) : (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-accent-600" />
                    <StatusBadge
                      label={data.journey_status}
                      tone={data.is_active ? "success" : "neutral"}
                      withDot
                    />
                  </div>
                  <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
                    {data.student_display_name}&apos;s Arrival Journey
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    <strong>From:</strong> {data.starting_point} &rarr;{" "}
                    <strong>To:</strong> {data.destination}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  <p>
                    <strong>Last updated:</strong>{" "}
                    {data.last_updated_at
                      ? new Date(data.last_updated_at).toLocaleString()
                      : "Pending update"}
                  </p>
                  <p className="mt-0.5">
                    <strong>Link expires:</strong>{" "}
                    {new Date(data.expires_at).toLocaleString()}
                  </p>
                </div>
              </div>

              {data.latest_lat !== null && data.latest_lng !== null && (
                <p className="mt-3 rounded-xl bg-accent-50/70 px-3.5 py-2.5 text-xs font-medium text-accent-800">
                  Latest shared location:{" "}
                  {data.latest_location_label || "GPS Checkpoint"} (
                  {data.latest_lat.toFixed(4)}, {data.latest_lng.toFixed(4)})
                </p>
              )}
            </section>

            <MapContainer
              title="Live Arrival Map"
              subtitle="Read-only view shared by student"
              startPoint={
                data.origin_lat !== null && data.origin_lng !== null
                  ? {
                      label: data.starting_point,
                      lat: data.origin_lat,
                      lng: data.origin_lng,
                    }
                  : null
              }
              endPoint={
                data.dest_lat !== null && data.dest_lng !== null
                  ? {
                      label: data.destination,
                      lat: data.dest_lat,
                      lng: data.dest_lng,
                    }
                  : null
              }
              markers={
                data.latest_lat !== null && data.latest_lng !== null
                  ? [
                      {
                        id: "student-live",
                        label: `${data.student_display_name}: ${
                          data.latest_location_label || "Current Location"
                        }`,
                        lat: data.latest_lat,
                        lng: data.latest_lng,
                      },
                    ]
                  : []
              }
              heightClassName="h-72 sm:h-96"
            />

            <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-600 shadow-soft sm:grid-cols-2">
              <div>
                <h2 className="text-sm font-semibold text-navy-900">
                  Privacy Notice for Parents &amp; Guardians
                </h2>
                <p className="mt-1 leading-relaxed">
                  This read-only tracking link auto-refreshes every 15 seconds and shares only what the student explicitly opted in to display. It expires automatically when the journey completes or sharing is stopped.
                </p>
              </div>
              <div>
                <h2 className="text-sm font-semibold text-navy-900">
                  Official Chennai Emergency Helplines
                </h2>
                <p className="mt-1 leading-relaxed">
                  Emergency Police SOS: <strong>112</strong> &middot; Medical Ambulance:{" "}
                  <strong>108</strong> &middot; Indian Railways Help:{" "}
                  <strong>139</strong> &middot; TN Auto Helpline:{" "}
                  <strong>1800 425 5430</strong>
                </p>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
