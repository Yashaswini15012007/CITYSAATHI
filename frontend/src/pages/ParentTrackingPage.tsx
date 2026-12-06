import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  LocateFixed,
  PhoneCall,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Square,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { ErrorState } from "@/components/ErrorState";
import { InputField } from "@/components/InputField";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { MapContainer } from "@/components/MapContainer";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { fetchJourneys } from "@/services/journeyService";
import {
  completeSharedJourney,
  fetchTrackingStatus,
  startParentSharing,
  stopParentSharing,
  updateSharedLocation,
} from "@/services/trackingService";
import type {
  ApiError,
  JourneyRecord,
  ParentShareSession,
} from "@/types/api";

export function ParentTrackingPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const requestedJourneyId = searchParams.get("journeyId") || "";

  const [session, setSession] = useState<ParentShareSession | null>(null);
  const [journeys, setJourneys] = useState<JourneyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedJourneyId, setSelectedJourneyId] = useState<string>(requestedJourneyId);
  const [displayName, setDisplayName] = useState(
    profile?.full_name.split(" ")[0] || "Student"
  );
  const [startingPoint, setStartingPoint] = useState("Chennai Central Railway Station");
  const [destination, setDestination] = useState("Anna University / Guindy Hostel");
  const [expiresMinutes, setExpiresMinutes] = useState("120");
  const [optInConfirmed, setOptInConfirmed] = useState(false);

  const [checkpointLabel, setCheckpointLabel] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [stopDialogOpen, setStopDialogOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statusRes, journeyList] = await Promise.all([
        fetchTrackingStatus(),
        fetchJourneys(),
      ]);
      setSession(statusRes.active_session);
      const activeJourneys = journeyList.filter(
        (j) => j.journey_status === "Planned" || j.journey_status === "In Progress"
      );
      setJourneys(activeJourneys);
      if (requestedJourneyId) {
        const preselected = activeJourneys.find(
          (j) => String(j.id) === requestedJourneyId
        );
        if (preselected) {
          setSelectedJourneyId(String(preselected.id));
          setStartingPoint(preselected.origin_label);
          setDestination(preselected.destination_label);
        }
      }
    } catch (err) {
      setError((err as ApiError).message || "Unable to load Parent Arrival Buddy.");
    } finally {
      setLoading(false);
    }
  }, [requestedJourneyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (profile?.full_name) {
      setDisplayName((prev) => prev || profile.full_name.split(" ")[0]);
    }
  }, [profile]);

  const handleSelectJourney = (idStr: string) => {
    setSelectedJourneyId(idStr);
    const match = journeys.find((j) => String(j.id) === idStr);
    if (match) {
      setStartingPoint(match.origin_label);
      setDestination(match.destination_label);
    }
  };

  const handleStartSharing = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!displayName.trim() || !startingPoint.trim() || !destination.trim()) {
      setError("Display name, starting point, and destination are required.");
      return;
    }

    if (!optInConfirmed) {
      setError("Please confirm opt-in consent before enabling location sharing.");
      return;
    }

    const chosenJourney = journeys.find(
      (j) => String(j.id) === selectedJourneyId
    );
    setSubmitting(true);
    try {
      const created = await startParentSharing({
        journey_id: chosenJourney ? chosenJourney.id : null,
        student_display_name: displayName.trim(),
        starting_point: startingPoint.trim(),
        destination: destination.trim(),
        origin_lat: chosenJourney?.origin_lat ?? null,
        origin_lng: chosenJourney?.origin_lng ?? null,
        dest_lat: chosenJourney?.destination_lat ?? null,
        dest_lng: chosenJourney?.destination_lng ?? null,
        expires_in_minutes: Number(expiresMinutes) || 120,
        opt_in_confirmed: true,
      });
      setSession(created);
      showToast({
        tone: "success",
        title: "Location sharing enabled",
        message: "Unique parent tracking link generated.",
      });
    } catch (err) {
      setError((err as ApiError).message || "Could not start sharing.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendGpsPing = () => {
    if (!("geolocation" in navigator)) {
      showToast({
        tone: "warning",
        title: "Geolocation unavailable",
        message: "Browser GPS is unavailable here.",
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const updated = await updateSharedLocation({
            latitude: Number(pos.coords.latitude.toFixed(5)),
            longitude: Number(pos.coords.longitude.toFixed(5)),
            location_label: checkpointLabel.trim() || "Live GPS checkpoint",
          });
          setSession(updated);
          showToast({
            tone: "success",
            title: "Shared location updated",
          });
        } catch (err) {
          showToast({
            tone: "error",
            title: "Update failed",
            message: (err as ApiError).message,
          });
        }
      },
      () => {
        showToast({
          tone: "warning",
          title: "GPS permission denied",
          message: "Enable location permission to send live GPS updates.",
        });
      }
    );
  };

  const handleStopSharing = async () => {
    setStopDialogOpen(false);
    setSubmitting(true);
    try {
      const stopped = await stopParentSharing();
      setSession(stopped);
      showToast({
        tone: "info",
        title: "Sharing stopped",
        message: "Parent tracking link revoked and live coordinates cleared.",
      });
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could not stop sharing",
        message: (err as ApiError).message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteJourney = async () => {
    setSubmitting(true);
    try {
      const done = await completeSharedJourney();
      setSession(done);
      showToast({
        tone: "success",
        title: "Journey completed",
        message: "Location sharing has automatically stopped.",
      });
      await loadData();
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could not complete journey",
        message: (err as ApiError).message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const fullShareUrl =
    session?.share_path && typeof window !== "undefined"
      ? `${window.location.origin}${session.share_path}`
      : session?.share_path || "";

  const handleCopyLink = async () => {
    if (!fullShareUrl) return;
    try {
      await navigator.clipboard.writeText(fullShareUrl);
      showToast({ tone: "success", title: "Parent link copied" });
    } catch {
      showToast({ tone: "info", title: "Share link", message: fullShareUrl });
    }
  };

  const handleNativeShare = async () => {
    if (!fullShareUrl) return;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${displayName}'s CitySaathi Arrival Tracking`,
          text: `Track my Chennai arrival from ${session?.starting_point || startingPoint} to ${session?.destination || destination}:`,
          url: fullShareUrl,
        });
        return;
      } catch {
        // Fallback to copy if user dismissed native share sheet
      }
    }
    await handleCopyLink();
  };

  const handleCopySafetyAlert = async () => {
    const coordsText =
      session?.latest_lat && session?.latest_lng
        ? `Current GPS: ${session.latest_lat.toFixed(5)}, ${session.latest_lng.toFixed(5)} (${session.latest_location_label || "Checkpoint"}).`
        : "No live GPS checkpoint captured yet.";
    const linkText = fullShareUrl ? ` Live read-only link: ${fullShareUrl}` : "";
    const msg = `CitySaathi Safety Update — ${displayName} travelling from ${
      session?.starting_point || startingPoint
    } to ${session?.destination || destination}. ${coordsText}${linkText}`.trim();
    try {
      await navigator.clipboard.writeText(msg);
      showToast({
        tone: "success",
        title: "Emergency message copied",
        message: "Ready to paste in WhatsApp or SMS to a parent or helpline.",
      });
    } catch {
      showToast({ tone: "info", title: "Safety message", message: msg });
    }
  };

  if (loading) {
    return <LoadingIndicator label="Loading Parent Arrival Buddy..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <StatusBadge label="Privacy-First · Parent Arrival Buddy" tone="success" />
          <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
            Parent Arrival Buddy
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Opt-in, expiring link sharing for parents without exposing account details.
          </p>
        </div>

        <StatusBadge
          label={
            session?.is_active
              ? "Sharing Active"
              : session?.journey_status === "Completed"
              ? "Journey Completed"
              : "Sharing Inactive"
          }
          tone={
            session?.is_active
              ? "success"
              : session?.journey_status === "Completed"
              ? "info"
              : "neutral"
          }
          withDot
        />
      </div>

      {error && <ErrorState title="Tracking error" message={error} />}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          {!session?.is_active ? (
            <form
              onSubmit={handleStartSharing}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft"
            >
              <h2 className="text-base font-semibold text-navy-900">
                Start Opt-In Journey Sharing
              </h2>

              {journeys.length > 0 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="associate-journey"
                    className="block text-sm font-medium text-navy-800"
                  >
                    Link Existing Journey (optional)
                  </label>
                  <select
                    id="associate-journey"
                    value={selectedJourneyId}
                    onChange={(e) => handleSelectJourney(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
                  >
                    <option value="">Start a new tracked arrival</option>
                    {journeys.map((j) => (
                      <option key={j.id} value={String(j.id)}>
                        {j.origin_label} &rarr; {j.destination_label} ({j.journey_status})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <InputField
                label="Display Name Shown to Parent"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                helperText="Only this display name is shown; email/phone stay private."
              />

              <InputField
                label="Starting Point"
                value={startingPoint}
                onChange={(e) => setStartingPoint(e.target.value)}
              />

              <InputField
                label="Destination"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="share-expiry"
                  className="block text-sm font-medium text-navy-800"
                >
                  Link Expiration
                </label>
                <select
                  id="share-expiry"
                  value={expiresMinutes}
                  onChange={(e) => setExpiresMinutes(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
                >
                  <option value="60">1 hour</option>
                  <option value="120">2 hours</option>
                  <option value="240">4 hours</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-navy-800">
                <input
                  type="checkbox"
                  checked={optInConfirmed}
                  onChange={(e) => setOptInConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-accent-600"
                />
                <span>
                  I explicitly opt in to generate a private expiring tracking link for
                  this journey.
                </span>
              </label>

              <PrimaryButton
                type="submit"
                fullWidth
                loading={submitting}
                leftIcon={<Share2 className="h-4 w-4" />}
              >
                Enable Sharing &amp; Create Link
              </PrimaryButton>
            </form>
          ) : (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-white p-5 shadow-soft">
              <div className="flex items-center gap-2 text-emerald-700">
                <ShieldCheck className="h-5 w-5" />
                <h2 className="text-base font-semibold text-navy-900">
                  Live Sharing Active
                </h2>
              </div>

              <div className="space-y-1 text-xs text-slate-600">
                <p>
                  <strong>Route:</strong> {session.starting_point} &rarr;{" "}
                  {session.destination}
                </p>
                <p>
                  <strong>Expires:</strong>{" "}
                  {new Date(session.expires_at).toLocaleString()}
                </p>
                {session.last_updated_at && (
                  <p>
                    <strong>Last updated:</strong>{" "}
                    {new Date(session.last_updated_at).toLocaleString()}
                  </p>
                )}
              </div>

              {session.share_path && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Parent Tracking Link (No Login Required)
                  </p>
                  <p className="break-all text-xs font-medium text-brand-700">
                    {fullShareUrl}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <SecondaryButton
                      className="min-h-[36px] px-3 py-1.5 text-xs"
                      onClick={handleCopyLink}
                      leftIcon={<Copy className="h-3.5 w-3.5" />}
                    >
                      Copy Link
                    </SecondaryButton>
                    <SecondaryButton
                      className="min-h-[36px] px-3 py-1.5 text-xs"
                      onClick={handleNativeShare}
                      leftIcon={<Share2 className="h-3.5 w-3.5" />}
                    >
                      Share Link
                    </SecondaryButton>
                    <Link to={session.share_path}>
                      <SecondaryButton
                        className="min-h-[36px] px-3 py-1.5 text-xs"
                        leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                      >
                        Open Parent View
                      </SecondaryButton>
                    </Link>
                  </div>
                </div>
              )}

              <InputField
                label="Checkpoint Note (optional)"
                placeholder="e.g., Boarded Metro at Central"
                value={checkpointLabel}
                onChange={(e) => setCheckpointLabel(e.target.value)}
              />

              <div className="flex flex-col gap-2">
                <SecondaryButton
                  fullWidth
                  onClick={handleSendGpsPing}
                  leftIcon={<LocateFixed className="h-4 w-4 text-accent-600" />}
                >
                  Update Location via GPS
                </SecondaryButton>
                <div className="grid grid-cols-2 gap-2">
                  <PrimaryButton
                    variant="blue"
                    loading={submitting}
                    onClick={handleCompleteJourney}
                    leftIcon={<CheckCircle2 className="h-4 w-4" />}
                  >
                    Complete
                  </PrimaryButton>
                  <PrimaryButton
                    variant="danger"
                    loading={submitting}
                    onClick={() => setStopDialogOpen(true)}
                    leftIcon={<Square className="h-4 w-4" />}
                  >
                    Stop Sharing
                  </PrimaryButton>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-3">
          <MapContainer
            title="Shared Journey Map"
            subtitle={
              session?.latest_lat && session?.latest_lng
                ? `Latest shared point: ${session.latest_lat.toFixed(4)}, ${session.latest_lng.toFixed(4)}`
                : "Enable sharing to display live checkpoints"
            }
            startPoint={
              session?.origin_lat && session?.origin_lng
                ? {
                    label: session.starting_point,
                    lat: session.origin_lat,
                    lng: session.origin_lng,
                  }
                : null
            }
            endPoint={
              session?.dest_lat && session?.dest_lng
                ? {
                    label: session.destination,
                    lat: session.dest_lat,
                    lng: session.dest_lng,
                  }
                : null
            }
            markers={
              session?.latest_lat && session?.latest_lng
                ? [
                    {
                      id: "latest",
                      label:
                        session.latest_location_label || "Latest shared location",
                      lat: session.latest_lat,
                      lng: session.latest_lng,
                    },
                  ]
                : []
            }
            heightClassName="h-72 sm:h-80 lg:h-[420px]"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2.5 rounded-2xl border border-accent-600/20 bg-accent-50/35 p-4">
              <div className="flex items-center gap-2 text-accent-700">
                <Lock className="h-4 w-4" />
                <h2 className="text-sm font-semibold text-navy-900">
                  Consent &amp; Privacy Guarantees
                </h2>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700">
                <li>1. Opt-in checkbox is required before creating any tracking link.</li>
                <li>2. Parent links use 256-bit unguessable tokens and expire automatically.</li>
                <li>3. Email, phone number, and college account details stay completely hidden.</li>
                <li>4. Pressing Stop Sharing or Complete wipes retained coordinates immediately.</li>
              </ul>
            </div>

            <div className="space-y-2.5 rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-rose-700">
                  <ShieldAlert className="h-4 w-4" />
                  <h2 className="text-sm font-semibold text-navy-900">
                    24×7 Emergency Assistance
                  </h2>
                </div>
                <StatusBadge label="Quick SOS" tone="error" />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <a
                  href="tel:112"
                  className="flex items-center justify-between rounded-xl border border-rose-200 bg-white px-3 py-2 font-semibold text-navy-900 hover:bg-rose-50"
                >
                  <span>Police SOS</span>
                  <span className="inline-flex items-center gap-1 text-rose-700">
                    <PhoneCall className="h-3.5 w-3.5" />
                    112
                  </span>
                </a>
                <a
                  href="tel:18004255430"
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold text-navy-900 hover:bg-slate-50"
                >
                  <span>Auto Help</span>
                  <span className="text-accent-700">1800 425 5430</span>
                </a>
                <a
                  href="tel:108"
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold text-navy-900 hover:bg-slate-50"
                >
                  <span>Medical</span>
                  <span className="text-accent-700">108</span>
                </a>
                <a
                  href="tel:139"
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold text-navy-900 hover:bg-slate-50"
                >
                  <span>Railway</span>
                  <span className="text-accent-700">139</span>
                </a>
              </div>
              <SecondaryButton
                fullWidth
                className="min-h-[38px] text-xs"
                onClick={handleCopySafetyAlert}
                leftIcon={<Copy className="h-3.5 w-3.5 text-rose-600" />}
              >
                Copy Safety Alert &amp; GPS Summary
              </SecondaryButton>
            </div>
          </div>
        </div>
      </div>

      <ConfirmationDialog
        open={stopDialogOpen}
        title="Stop sharing your location?"
        description="Your parent tracking link will be revoked immediately and retained live coordinates will be cleared."
        confirmLabel="Stop Sharing"
        destructive
        onConfirm={handleStopSharing}
        onCancel={() => setStopDialogOpen(false)}
      />
    </div>
  );
}
