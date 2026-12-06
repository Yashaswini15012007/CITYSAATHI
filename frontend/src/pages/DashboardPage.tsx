import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  Bus,
  Calculator,
  Compass,
  Flame,
  History,
  LocateFixed,
  MapPin,
  MessageSquare,
  PhoneCall,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { BrandMark } from "@/components/BrandLogo";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FeatureCard } from "@/components/FeatureCard";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { MapContainer, type MapMarker } from "@/components/MapContainer";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";
import { FirstWeekCompanion } from "@/features/firstWeek/FirstWeekCompanion";
import { useToast } from "@/hooks/useToast";
import {
  fetchDashboardSummary,
  toggleFirstWeekTask,
} from "@/services/companionService";
import type { ApiError, DashboardSummary, JourneyStatus } from "@/types/api";

const STATUS_TONE: Record<JourneyStatus, BadgeTone> = {
  Planned: "info",
  "In Progress": "warning",
  Completed: "success",
  Cancelled: "error",
};

const QUICK_LINKS = [
  { to: "/arrive", label: "Plan Arrival" },
  { to: "/ride", label: "Find Bus" },
  { to: "/fare-checker", label: "Check Auto Fare" },
  { to: "/talk", label: "Driver Phrases" },
  { to: "/saved-places", label: "Saved Places" },
  { to: "/trip-history", label: "Trip History" },
  { to: "/parent-tracking", label: "Parent Buddy" },
  { to: "/heatmap", label: "Overcharge Map" },
];

export function DashboardPage() {
  const { showToast } = useToast();
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingTaskKey, setUpdatingTaskKey] = useState<string | null>(null);
  const [coordsLabel, setCoordsLabel] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDashboardSummary();
      setDashboard(data);
    } catch (err) {
      setError((err as ApiError).message || "Unable to load student dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleToggleFirstWeek = async (taskKey: string, completed: boolean) => {
    setUpdatingTaskKey(taskKey);
    try {
      const updatedFirstWeek = await toggleFirstWeekTask(taskKey, completed);
      setDashboard((prev) =>
        prev ? { ...prev, first_week: updatedFirstWeek } : prev
      );
      showToast({
        tone: "success",
        title: completed ? "Milestone completed" : "Milestone reopened",
        message: "First-week progress saved.",
      });
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could not update milestone",
        message: (err as ApiError).message,
      });
    } finally {
      setUpdatingTaskKey(null);
    }
  };

  const handleDetectLocation = () => {
    if (!("geolocation" in navigator)) {
      showToast({
        tone: "warning",
        title: "Geolocation unsupported",
        message: "Browser location is unavailable on this device.",
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const label = `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`;
        setCoordsLabel(label);
        showToast({
          tone: "success",
          title: "Current location detected",
          message: `Coordinates: ${label}`,
        });
      },
      () => {
        showToast({
          tone: "warning",
          title: "Location access declined",
          message: "Using your registered target city instead.",
        });
      }
    );
  };

  const mapMarkers: MapMarker[] = useMemo(() => {
    if (!dashboard) return [];
    return dashboard.saved_locations
      .filter((loc) => loc.latitude !== null && loc.longitude !== null)
      .map((loc) => ({
        id: String(loc.id),
        label: `${loc.name} (${loc.category})`,
        lat: loc.latitude as number,
        lng: loc.longitude as number,
      }));
  }, [dashboard]);

  if (loading) {
    return <LoadingIndicator label="Loading your CitySaathi dashboard..." />;
  }

  if (error || !dashboard) {
    return (
      <ErrorState
        title="Dashboard unavailable"
        message={error || "Failed to load student data."}
        onRetry={loadDashboard}
      />
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3.5">
            <BrandMark size="lg" className="hidden sm:block" />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  label={`Location: ${coordsLabel || dashboard.student.target_city}`}
                  tone="info"
                  withDot
                />
                <StatusBadge label={dashboard.student.college} tone="neutral" />
                <StatusBadge
                  label={
                    dashboard.parent_sharing.is_active
                      ? "Parent Sharing Active"
                      : "Parent Sharing Off"
                  }
                  tone={dashboard.parent_sharing.is_active ? "success" : "warning"}
                  withDot
                />
              </div>
              <h1 className="text-xl font-bold text-navy-900 sm:text-2xl">
                {dashboard.student.full_name}
              </h1>
              <p className="text-sm text-slate-500">{dashboard.welcome_message}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton
              onClick={handleDetectLocation}
              leftIcon={<LocateFixed className="h-4 w-4 text-accent-600" />}
            >
              {coordsLabel ? "Refresh GPS" : "Detect Location"}
            </SecondaryButton>
            <Link to="/parent-tracking">
              <SecondaryButton
                leftIcon={<ShieldCheck className="h-4 w-4 text-navy-900" />}
              >
                Parent Buddy
              </SecondaryButton>
            </Link>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
          {QUICK_LINKS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="inline-flex min-h-[34px] items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-navy-800 transition-colors hover:border-saffron-500 hover:bg-accent-50 hover:text-accent-700"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-navy-900">
            Core Travel Modules
          </h2>
          <span className="text-xs font-medium text-slate-500">
            ARRIVE · RIDE · TALK
          </span>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <FeatureCard
            title="ARRIVE"
            subtitle="Smart Journey Planner"
            description="Plan arrival routes from railway stations, bus terminals, and the airport."
            to="/arrive"
            icon={Compass}
            badgeText="Navigation"
            badgeTone="info"
            accent="teal"
          />
          <FeatureCard
            title="RIDE"
            subtitle="Chennai Bus Finder"
            description="Find MTC buses, nearby stops, and feeder connections across Chennai."
            to="/ride"
            icon={Bus}
            badgeText="Transit"
            badgeTone="success"
            accent="blue"
          />
          <FeatureCard
            title="TALK"
            subtitle="AI Driver Communication"
            description="Translate local directions and fare phrases clearly with drivers."
            to="/talk"
            icon={MessageSquare}
            badgeText="Tamil Assist"
            badgeTone="warning"
            accent="saffron"
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <FeatureCard
            title="Auto Fare Checker"
            subtitle="Tamil Nadu Tariff Engine"
            description="Verify driver quotes against official G.O. Ms. No. 366 tariff rules."
            to="/fare-checker"
            icon={Calculator}
            badgeText="Tariff Tool"
            badgeTone="neutral"
            accent="blue"
          />
          <FeatureCard
            title="Overcharge Heatmap"
            subtitle="Chennai Safety Alerts"
            description="Inspect crowdsourced fare inflation hotspots and submit anonymized reports."
            to="/heatmap"
            icon={Flame}
            badgeText="Safety"
            badgeTone="warning"
            accent="saffron"
          />
        </div>
      </section>

      <FirstWeekCompanion
        summary={dashboard.first_week}
        onToggleTask={handleToggleFirstWeek}
        updatingTaskKey={updatingTaskKey}
      />

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bookmark className="h-4 w-4 text-accent-600" />
              <h2 className="text-base font-semibold text-navy-900">
                Saved Locations ({dashboard.saved_locations_count})
              </h2>
            </div>
            <Link
              to="/saved-places"
              className="text-xs font-semibold text-brand-600 hover:underline"
            >
              Manage all &rarr;
            </Link>
          </div>

          {dashboard.saved_locations.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="No saved locations yet"
              description="Bookmark your college, hostel, mess, and nearest ATM for quick planning."
              action={
                <Link
                  to="/saved-places"
                  className="text-xs font-semibold text-accent-700 hover:underline"
                >
                  Add your first location &rarr;
                </Link>
              }
            />
          ) : (
            <div className="space-y-2.5">
              {dashboard.saved_locations.map((loc) => (
                <div
                  key={loc.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-navy-900">
                        {loc.name}
                      </p>
                      <StatusBadge label={loc.category} tone="neutral" />
                    </div>
                    <p className="truncate text-xs text-slate-600">{loc.address}</p>
                  </div>
                  <Link
                    to={`/arrive?destination=${encodeURIComponent(loc.name)}${
                      loc.latitude !== null && loc.longitude !== null
                        ? `&destLat=${loc.latitude}&destLng=${loc.longitude}`
                        : ""
                    }`}
                    className="shrink-0 text-xs font-semibold text-brand-600 hover:underline"
                  >
                    Plan &rarr;
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-brand-600" />
              <h2 className="text-base font-semibold text-navy-900">
                Recent Journeys
              </h2>
            </div>
            <Link
              to="/trip-history"
              className="text-xs font-semibold text-brand-600 hover:underline"
            >
              View history &rarr;
            </Link>
          </div>

          {dashboard.recent_journeys.length === 0 ? (
            <EmptyState
              icon={History}
              title="No recent journeys"
              description="Plan a route in ARRIVE or log a trip in Trip History to see your commutes here."
              action={
                <Link
                  to="/trip-history"
                  className="text-xs font-semibold text-accent-700 hover:underline"
                >
                  Log a journey &rarr;
                </Link>
              }
            />
          ) : (
            <div className="space-y-2.5">
              {dashboard.recent_journeys.map((trip) => (
                <div
                  key={trip.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-navy-900">
                      {trip.starting_point} &rarr; {trip.destination}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {new Date(trip.journey_date).toLocaleDateString()} &middot;{" "}
                      {trip.transport_mode}
                    </p>
                  </div>
                  <StatusBadge
                    label={trip.journey_status}
                    tone={STATUS_TONE[trip.journey_status] || "neutral"}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-navy-900">
                Parent Sharing Status
              </h2>
              <StatusBadge
                label={dashboard.parent_sharing.is_active ? "Active" : "Inactive"}
                tone={dashboard.parent_sharing.is_active ? "success" : "neutral"}
                withDot
              />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {dashboard.parent_sharing.is_active
                ? `Sharing arrival checkpoints with ${
                    dashboard.parent_sharing.guardian_name || "guardian"
                  }.`
                : "No live trip is currently shared. Start Parent Arrival Buddy when travelling late or arriving in Chennai."}
            </p>
            <Link
              to="/parent-tracking"
              className="mt-3 inline-block text-xs font-semibold text-brand-600 hover:underline"
            >
              Configure Parent Buddy &rarr;
            </Link>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                  <PhoneCall className="h-4 w-4" />
                </div>
                <h2 className="text-sm font-semibold text-navy-900">
                  Chennai Emergency Assistance
                </h2>
              </div>
              <StatusBadge label="24×7 Official" tone="error" />
            </div>
            <ul className="mt-3 space-y-2 text-xs text-slate-600">
              <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span>All-in-One Police / SOS</span>
                <strong className="font-bold text-navy-900">112</strong>
              </li>
              <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span>TN Auto Overcharge Helpline</span>
                <strong className="font-bold text-navy-900">1800 425 5430</strong>
              </li>
              <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span>Medical Ambulance · Railway Help</span>
                <strong className="font-bold text-navy-900">108 · 139</strong>
              </li>
            </ul>
          </div>
        </div>

        <div className="lg:col-span-2">
          <MapContainer
            title="Your Saved Places in Chennai"
            subtitle={
              mapMarkers.length > 0
                ? `Showing ${mapMarkers.length} pinned location(s)`
                : "Add coordinates to Saved Places to pin them on the map"
            }
            markers={mapMarkers}
            heightClassName="h-72 sm:h-80"
          />
        </div>
      </section>
    </div>
  );
}
