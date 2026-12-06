import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, History, Plus, XCircle } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { InputField } from "@/components/InputField";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SearchBar } from "@/components/SearchBar";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";
import { useToast } from "@/hooks/useToast";
import {
  createTrip,
  fetchTrips,
  updateTripStatus,
} from "@/services/companionService";
import {
  TRANSPORT_MODES,
  type ApiError,
  type JourneyStatus,
  type TransportMode,
  type TripRecord,
} from "@/types/api";

const STATUS_FILTERS: Array<"All" | JourneyStatus> = [
  "All",
  "Planned",
  "In Progress",
  "Completed",
  "Cancelled",
];

const STATUS_TONE: Record<JourneyStatus, BadgeTone> = {
  Planned: "info",
  "In Progress": "warning",
  Completed: "success",
  Cancelled: "error",
};

export function TripHistoryPage() {
  const { showToast } = useToast();
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | JourneyStatus>("All");

  const [formOpen, setFormOpen] = useState(false);
  const [startingPoint, setStartingPoint] = useState("");
  const [destination, setDestination] = useState("");
  const [transportMode, setTransportMode] = useState<TransportMode>("MTC Bus");
  const [journeyStatus, setJourneyStatus] = useState<JourneyStatus>("Completed");
  const [saving, setSaving] = useState(false);

  const loadTrips = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchTrips({
        status: statusFilter === "All" ? undefined : statusFilter,
        search: query.trim() || undefined,
      });
      setTrips(items);
    } catch (err) {
      setError((err as ApiError).message || "Unable to load trip history.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, query]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  const handleLogTrip = async (event: FormEvent) => {
    event.preventDefault();
    if (startingPoint.trim().length < 2 || destination.trim().length < 2) {
      showToast({
        tone: "warning",
        title: "Enter route endpoints",
        message: "Starting point and destination are required.",
      });
      return;
    }

    setSaving(true);
    try {
      await createTrip({
        starting_point: startingPoint.trim(),
        destination: destination.trim(),
        transport_mode: transportMode,
        journey_status: journeyStatus,
      });
      setStartingPoint("");
      setDestination("");
      setFormOpen(false);
      showToast({
        tone: "success",
        title: "Journey recorded",
        message: "Added to your Trip History.",
      });
      await loadTrips();
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could not save trip",
        message: (err as ApiError).message,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: number, nextStatus: JourneyStatus) => {
    try {
      await updateTripStatus(id, nextStatus);
      showToast({
        tone: "success",
        title: `Trip marked ${nextStatus}`,
      });
      await loadTrips();
    } catch (err) {
      showToast({
        tone: "error",
        title: "Status update failed",
        message: (err as ApiError).message,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <StatusBadge label="Student Space · Trip History" tone="neutral" />
          <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
            Trip History
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track your planned and completed Chennai commutes with dates and modes.
          </p>
        </div>
        <PrimaryButton
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => setFormOpen((prev) => !prev)}
        >
          {formOpen ? "Close Form" : "Log Journey"}
        </PrimaryButton>
      </div>

      {formOpen && (
        <form
          onSubmit={handleLogTrip}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
        >
          <h2 className="text-base font-semibold text-navy-900">Record a Journey</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Starting Point"
              placeholder="e.g., Chennai Central"
              value={startingPoint}
              onChange={(e) => setStartingPoint(e.target.value)}
            />
            <InputField
              label="Destination"
              placeholder="e.g., Guindy Campus Hostel"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="trip-mode"
                className="block text-sm font-medium text-navy-800"
              >
                Transport Mode
              </label>
              <select
                id="trip-mode"
                value={transportMode}
                onChange={(e) => setTransportMode(e.target.value as TransportMode)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
              >
                {TRANSPORT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="trip-status"
                className="block text-sm font-medium text-navy-800"
              >
                Journey Status
              </label>
              <select
                id="trip-status"
                value={journeyStatus}
                onChange={(e) => setJourneyStatus(e.target.value as JourneyStatus)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
              >
                <option value="Planned">Planned</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setFormOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton type="submit" loading={saving}>
              Save Journey
            </PrimaryButton>
          </div>
        </form>
      )}

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
        <SearchBar
          value={query}
          onChange={setQuery}
          placeholder="Filter by starting point, destination, or transport mode..."
        />
        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((statusItem) => (
            <button
              key={statusItem}
              type="button"
              onClick={() => setStatusFilter(statusItem)}
              className={`min-h-[34px] rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                statusFilter === statusItem
                  ? "border-brand-600 bg-brand-50 text-brand-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {statusItem}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorState title="Could not load trips" message={error} onRetry={loadTrips} />}

      {loading ? (
        <LoadingIndicator label="Loading trip history..." />
      ) : trips.length === 0 ? (
        <EmptyState
          icon={History}
          title="No recorded trips yet"
          description="Plan a route in ARRIVE or click Log Journey above to track your travels."
        />
      ) : (
        <div className="space-y-3">
          {trips.map((trip) => (
            <div
              key={trip.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-navy-900">
                    {trip.starting_point} &rarr; {trip.destination}
                  </p>
                  <StatusBadge
                    label={trip.journey_status}
                    tone={STATUS_TONE[trip.journey_status] || "neutral"}
                  />
                </div>
                <p className="text-xs text-slate-600">
                  Date: {new Date(trip.journey_date).toLocaleString()} &middot; Mode:{" "}
                  <span className="font-medium text-navy-800">
                    {trip.transport_mode}
                  </span>
                </p>
              </div>

              {trip.journey_status !== "Completed" &&
                trip.journey_status !== "Cancelled" && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleStatusChange(trip.id, "Completed")}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Complete
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusChange(trip.id, "Cancelled")}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  </div>
                )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
