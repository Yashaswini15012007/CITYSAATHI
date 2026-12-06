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
  Route,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { BrandMark } from "@/components/BrandLogo";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FeatureCard } from "@/components/FeatureCard";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { MapContainer, type MapMarker } from "@/components/MapContainer";
import { PrimaryButton } from "@/components/PrimaryButton";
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
  { to: "/ride", label: "Find Bus (RIDE)" },
  { to: "/fare-checker", label: "Check Auto Fare" },
  { to: "/talk", label: "Driver Phrases (TALK)" },
  { to: "/parent-tracking", label: "Parent Buddy" },
  { to: "/heatmap", label: "Overcharge Map" },
  { to: "/saved-places", label: "Saved Places" },
  { to: "/trip-history", label: "Trip History" },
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

  const stats = dashboard.travel_stats ?? {
    total_trips: dashboard.recent_journeys.length,
    completed_trips: dashboard.recent_journeys.filter(
      (t) => t.journey_status === "Completed"
    ).length,
    active_journeys: dashboard.recent_journeys.filter(
      (t) => t.journey_status === "Planned" || t.journey_status === "In Progress"
    ).length,
    total_distance_km: 0,
    talk_translations_count: 0,
    overcharge_reports_count: 0,
    community_reports_count: 0,
  };

  const firstName = dashboard.student.full_name.split(" ")[0] || "Student";

  return (
    <div className="space-y-6">
      {/* Teal & White Welcome Hero */}
      <section className="rounded-2xl border border-accent-600/25 bg-gradient-to-br from-white via-accent-50/45 to-white p-5 shadow-card sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3.5">
            <BrandMark size="lg" className="hidden shrink-0 sm:block" />
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  label={`City: ${coordsLabel || dashboard.student.target_city}`}
                  tone="info"
                  withDot
                />
                <StatusBadge label={dashboard.student.college} tone="neutral" />
                <StatusBadge
                  label={`Lang: ${dashboard.student.preferred_language}`}
                  tone="neutral"
                />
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
              <h1 className="text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
                Welcome back, {firstName}
              </h1>
              <p className="text-sm leading-relaxed text-slate-600">
                {dashboard.welcome_message}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link to="/arrive">
              <PrimaryButton leftIcon={<Compass className="h-4 w-4" />}>
                Plan Arrival
              </PrimaryButton>
            </Link>
            <SecondaryButton
              onClick={handleDetectLocation}
              leftIcon={<LocateFixed className="h-4 w-4 text-accent-600" />}
            >
              {coordsLabel ? "Refresh GPS" : "Detect GPS"}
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

        <div className="mt-4 flex flex-wrap gap-2 border-t border-accent-600/15 pt-4">
          {QUICK_LINKS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="inline-flex min-h-[34px] items-center rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-navy-800 transition-colors hover:border-accent-600 hover:bg-accent-50 hover:text-accent-700"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </section>

      {/* Real Database Travel Statistics */}
      <section aria-label="Travel statistics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Link
          to="/trip-history"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft transition-colors hover:border-accent-600/40"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Trips Logged
            </span>
            <History className="h-4 w-4 text-accent-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-navy-900">{stats.total_trips}</p>
          <p className="mt-0.5 text-xs text-slate-600">
            {stats.completed_trips} completed journey(s)
          </p>
        </Link>

        <Link
          to="/arrive"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft transition-colors hover:border-accent-600/40"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Distance Planned
            </span>
            <Route className="h-4 w-4 text-accent-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-navy-900">
            {stats.total_distance_km} km
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            {stats.active_journeys} active ARRIVE route(s)
          </p>
        </Link>

        <Link
          to="/saved-places"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft transition-colors hover:border-accent-600/40"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Saved Places
            </span>
            <Bookmark className="h-4 w-4 text-accent-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-navy-900">
            {dashboard.saved_locations_count}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            Hostel, college &amp; hub pins
          </p>
        </Link>

        <Link
          to="/talk"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft transition-colors hover:border-accent-600/40"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Driver Translations
            </span>
            <MessageSquare className="h-4 w-4 text-saffron-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-navy-900">
            {stats.talk_translations_count}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            {stats.overcharge_reports_count} safety report(s) filed
          </p>
        </Link>
      </section>

      {/* Core Travel & Safety Modules */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-navy-900">
            Core Travel &amp; Safety Modules
          </h2>
          <span className="text-xs font-semibold text-accent-700">
            Real-Time Navigation &middot; Official Tariffs &middot; Driver Assist
          </span>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <FeatureCard
            title="ARRIVE"
            subtitle="Smart Journey Planner"
            description="Calculate real OSRM road, bicycle, walking, and GTFS transit routes from stations or GPS."
            to="/arrive"
            icon={Compass}
            badgeText="Navigation"
            badgeTone="info"
            accent="teal"
            statText={`${stats.active_journeys} active · ${stats.total_distance_km} km saved`}
            ctaLabel="Explore ARRIVE"
          />
          <FeatureCard
            title="RIDE"
            subtitle="Live Chennai MTC Buses"
            description="Track third-party live MTC buses, view trip predictions, and search 1,120+ static GTFS routes."
            to="/ride"
            icon={Bus}
            badgeText="Live Transit"
            badgeTone="success"
            accent="teal"
            statText="Reclaim Chennai RT + GTFS"
            ctaLabel="Explore RIDE"
          />
          <FeatureCard
            title="TALK"
            subtitle="Driver Communication & TTS"
            description="Translate English, Telugu, or Hindi to spoken Chennai Tamil audio with editable driver cards."
            to="/talk"
            icon={MessageSquare}
            badgeText="Tamil Audio"
            badgeTone="warning"
            accent="saffron"
            statText={`${stats.talk_translations_count} phrase(s) in history`}
            ctaLabel="Explore TALK"
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <FeatureCard
            title="Auto Fare Checker"
            subtitle="Tamil Nadu Tariff Engine"
            description="Verify driver fare quotes using deterministic G.O. Ms. No. 366 day/night tariff math."
            to="/fare-checker"
            icon={Calculator}
            badgeText="Tariff Tool"
            badgeTone="neutral"
            accent="blue"
            statText="₹50 min · ₹25/extra km · 1.5x night"
            ctaLabel="Explore Fare Checker"
          />
          <FeatureCard
            title="Overcharge Map"
            subtitle="Chennai Safety Alerts"
            description="Inspect anonymized hotspot clusters and log unverified fare reports safely."
            to="/heatmap"
            icon={Flame}
            badgeText="Safety Map"
            badgeTone="warning"
            accent="saffron"
            statText={`${stats.community_reports_count} community report(s)`}
            ctaLabel="Explore Overcharge Map"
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
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bookmark className="h-4 w-4 text-accent-600" />
              <h2 className="text-base font-semibold text-navy-900">
                Saved Locations ({dashboard.saved_locations_count})
              </h2>
            </div>
            <Link
              to="/saved-places"
              className="text-xs font-semibold text-accent-700 hover:underline"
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
                    className="shrink-0 text-xs font-semibold text-accent-700 hover:underline"
                  >
                    Plan &rarr;
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-accent-600" />
              <h2 className="text-base font-semibold text-navy-900">
                Recent Journeys
              </h2>
            </div>
            <Link
              to="/trip-history"
              className="text-xs font-semibold text-accent-700 hover:underline"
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
          <div className="rounded-2xl border border-accent-600/20 bg-white p-5 shadow-soft">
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
                ? `Sharing live arrival link${
                    dashboard.parent_sharing.destination
                      ? ` to ${dashboard.parent_sharing.destination}`
                      : ""
                  }${
                    dashboard.parent_sharing.last_checkpoint
                      ? ` (Latest: ${dashboard.parent_sharing.last_checkpoint})`
                      : ""
                  }.`
                : "No live trip is currently shared. Start consent-based Parent Buddy when travelling late or arriving in Chennai."}
            </p>
            <Link
              to="/parent-tracking"
              className="mt-3 inline-block text-xs font-semibold text-accent-700 hover:underline"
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
                <a href="tel:112" className="font-bold text-navy-900 hover:underline">
                  112
                </a>
              </li>
              <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span>TN Auto Overcharge Helpline</span>
                <a
                  href="tel:18004255430"
                  className="font-bold text-navy-900 hover:underline"
                >
                  1800 425 5430
                </a>
              </li>
              <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span>Medical Ambulance · Railway Help</span>
                <span className="font-bold text-navy-900">
                  <a href="tel:108" className="hover:underline">
                    108
                  </a>{" "}
                  ·{" "}
                  <a href="tel:139" className="hover:underline">
                    139
                  </a>
                </span>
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
