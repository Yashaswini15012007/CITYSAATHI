import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowLeftRight,
  Bookmark,
  Bus,
  Calculator,
  Clock,
  ExternalLink,
  Info,
  LocateFixed,
  Map,
  Radio,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { InputField } from "@/components/InputField";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import {
  MapContainer,
  type LiveBusMapMarker,
  type MapEndpoint,
  type MapMarker,
} from "@/components/MapContainer";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";
import { BusRouteDetailsCard } from "@/features/ride/BusRouteDetailsCard";
import { useToast } from "@/hooks/useToast";
import {
  fetchBusRouteDetails,
  fetchLiveBusOverview,
  fetchLiveBusRouteDetail,
  fetchSavedBusRoutes,
  removeSavedBusRoute,
  saveBusRoute,
  searchBusRoutes,
  searchBusStops,
  searchGtfsBusRoutes,
  searchGtfsBusStops,
} from "@/services/transportService";
import type {
  ApiError,
  BusStop,
  GtfsRouteSearchItem,
  GtfsStopItem,
  LiveBusOverviewResponse,
  LiveBusVehicle,
  LiveFeedStatus,
  LiveRouteDetailResponse,
  RouteMatchSummary,
  SavedBusRoute,
  TransportRouteDetailResponse,
  TransportSearchResponse,
} from "@/types/api";

const SERVICE_TYPES = ["All", "Ordinary", "Deluxe", "Express", "AC"] as const;

const FEED_STATUS_TONE: Record<LiveFeedStatus, BadgeTone> = {
  LIVE: "success",
  DELAYED: "warning",
  UNAVAILABLE: "error",
};

function formatTimeOnly(iso: string | null): string {
  if (!iso) return "Unknown";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatDelayLabel(seconds: number | null): string {
  if (seconds === null || seconds === undefined) return "Prediction";
  const mins = Math.round(seconds / 60);
  if (mins === 0) return "On time";
  return mins > 0 ? `+${mins} min` : `${mins} min`;
}

function formatBusPopupHtml(bus: LiveBusVehicle): string {
  const title = bus.is_matched_to_trip
    ? `Route ${bus.route_number || "?"} · Bus ${bus.vehicle_label}`
    : `Unmatched Bus ${bus.vehicle_label}`;
  const direction = bus.direction_label ? `<br/>Headsign: ${bus.direction_label}` : "";
  const updated = bus.position_timestamp
    ? `<br/>GPS: ${formatTimeOnly(bus.position_timestamp)}`
    : "";
  const nextStop =
    bus.next_stops.length > 0
      ? `<br/>Next: ${bus.next_stops[0].stop_name} (${formatTimeOnly(
          bus.next_stops[0].predicted_arrival_at
        )})`
      : bus.is_matched_to_trip
      ? "<br/>No live trip ETA"
      : "<br/>No route/trip matched in feed";
  return `<strong>${title}</strong>${direction}${updated}${nextStop}`;
}

export function RidePage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  // Live GTFS-RT state
  const [liveOverview, setLiveOverview] = useState<LiveBusOverviewResponse | null>(null);
  const [liveRouteDetail, setLiveRouteDetail] = useState<LiveRouteDetailResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState(true);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [routeFilter, setRouteFilter] = useState("");
  const [includeUnmatched, setIncludeUnmatched] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selectedBusId, setSelectedBusId] = useState<string | null>(null);
  const [gpsAnchor, setGpsAnchor] = useState<{ lat: number; lng: number } | null>(null);

  // Stop-to-stop search state (static GTFS + fallback catalog)
  const [originInput, setOriginInput] = useState(
    searchParams.get("origin") || "Chennai Central"
  );
  const [destinationInput, setDestinationInput] = useState(
    searchParams.get("destination") || "Anna University / CEG"
  );
  const [serviceType, setServiceType] =
    useState<(typeof SERVICE_TYPES)[number]>("All");

  const [originSuggestions, setOriginSuggestions] = useState<BusStop[]>([]);
  const [destSuggestions, setDestSuggestions] = useState<BusStop[]>([]);
  const [gtfsStopSuggestions, setGtfsStopSuggestions] = useState<GtfsStopItem[]>([]);
  const [allStopHints, setAllStopHints] = useState<BusStop[]>([]);

  const [searchResult, setSearchResult] =
    useState<TransportSearchResponse | null>(null);
  const [gtfsRoutes, setGtfsRoutes] = useState<GtfsRouteSearchItem[]>([]);
  const [routeDetail, setRouteDetail] =
    useState<TransportRouteDetailResponse | null>(null);
  const [savedRoutes, setSavedRoutes] = useState<SavedBusRoute[]>([]);

  const [mapStart, setMapStart] = useState<MapEndpoint | null>(null);
  const [mapEnd, setMapEnd] = useState<MapEndpoint | null>(null);
  const [mapMarkers, setMapMarkers] = useState<MapMarker[]>([]);
  const [mapPolyline, setMapPolyline] = useState<Array<[number, number]>>([]);

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const loadLiveFeed = useCallback(
    async (opts?: {
      routeNum?: string;
      anchor?: { lat: number; lng: number } | null;
      showUnmatched?: boolean;
      forceRefresh?: boolean;
      silent?: boolean;
    }) => {
      if (!opts?.silent) setLiveLoading(true);
      setLiveError(null);
      const targetRoute = opts?.routeNum ?? routeFilter;
      const targetAnchor = opts?.anchor !== undefined ? opts.anchor : gpsAnchor;
      const showUnmatched = opts?.showUnmatched ?? includeUnmatched;

      try {
        const overview = await fetchLiveBusOverview({
          route_number: targetRoute.trim() || undefined,
          lat: targetAnchor?.lat,
          lng: targetAnchor?.lng,
          radius_km: targetAnchor ? 3.5 : undefined,
          include_unmatched: showUnmatched,
          limit: 120,
          force_refresh: opts?.forceRefresh,
        });
        setLiveOverview(overview);

        if (targetRoute.trim()) {
          try {
            const detail = await fetchLiveBusRouteDetail(targetRoute.trim());
            setLiveRouteDetail(detail);
            if (detail.polyline.length > 1) {
              setMapPolyline(detail.polyline);
            }
            if (detail.stops.length >= 2) {
              setMapStart({
                label: detail.stops[0].stop_name,
                lat: detail.stops[0].stop_lat,
                lng: detail.stops[0].stop_lon,
              });
              setMapEnd({
                label: detail.stops[detail.stops.length - 1].stop_name,
                lat: detail.stops[detail.stops.length - 1].stop_lat,
                lng: detail.stops[detail.stops.length - 1].stop_lon,
              });
              setMapMarkers(
                detail.stops.slice(1, -1).map((s) => ({
                  id: s.stop_id,
                  label: `${s.stop_name}${s.stop_sequence !== null && s.stop_sequence !== undefined ? ` (#${s.stop_sequence})` : ""}`,
                  lat: s.stop_lat,
                  lng: s.stop_lon,
                }))
              );
            }
          } catch {
            setLiveRouteDetail(null);
          }
        } else {
          setLiveRouteDetail(null);
          if (overview.nearby_stops.length > 0) {
            setMapMarkers(
              overview.nearby_stops.map((s) => ({
                id: s.stop_id,
                label: `Stop: ${s.stop_name}`,
                lat: s.stop_lat,
                lng: s.stop_lon,
              }))
            );
          }
        }
      } catch (err) {
        setLiveError((err as ApiError).message || "Unable to contact live MTC endpoint.");
      } finally {
        setLiveLoading(false);
      }
    },
    [gpsAnchor, includeUnmatched, routeFilter]
  );

  const loadInitialStaticData = useCallback(async () => {
    try {
      const [stops, saved] = await Promise.all([
        searchBusStops(""),
        fetchSavedBusRoutes(),
      ]);
      setAllStopHints(stops);
      setSavedRoutes(saved);
    } catch {
      // Non-fatal static preload
    }
  }, []);

  useEffect(() => {
    void loadInitialStaticData();
    void loadLiveFeed();
    // Load initial feeds once on mount; interval handles subsequent polls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const pollSec = liveOverview?.poll_interval_seconds ?? 20;
    const id = window.setInterval(() => {
      void loadLiveFeed({ silent: true });
    }, pollSec * 1000);
    return () => window.clearInterval(id);
  }, [autoRefresh, liveOverview?.poll_interval_seconds, loadLiveFeed]);

  const handleUseNearbyGps = () => {
    if (!("geolocation" in navigator)) {
      showToast({
        tone: "warning",
        title: "Geolocation unavailable",
        message: "Use the route filter instead to find live MTC buses.",
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextAnchor = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setGpsAnchor(nextAnchor);
        setMapStart({ label: "Your GPS Location", ...nextAnchor });
        showToast({
          tone: "success",
          title: "Centered live buses near GPS",
          message: "Showing MTC buses and stops within 3.5 km.",
        });
        void loadLiveFeed({ anchor: nextAnchor });
      },
      () => {
        showToast({
          tone: "warning",
          title: "Location permission denied",
          message: "Showing city-wide active routes instead.",
        });
      }
    );
  };

  const handleFilterLiveRoute = (event: FormEvent) => {
    event.preventDefault();
    setSelectedBusId(null);
    void loadLiveFeed({ routeNum: routeFilter });
  };

  const handleSelectQuickRoute = (routeNo: string) => {
    setRouteFilter(routeNo);
    setSelectedBusId(null);
    void loadLiveFeed({ routeNum: routeNo });
  };

  const handleClearLiveFilter = () => {
    setRouteFilter("");
    setGpsAnchor(null);
    setSelectedBusId(null);
    setLiveRouteDetail(null);
    setMapStart(null);
    setMapEnd(null);
    setMapMarkers([]);
    setMapPolyline([]);
    void loadLiveFeed({ routeNum: "", anchor: null });
  };

  const handleOriginChange = async (value: string) => {
    setOriginInput(value);
    if (value.trim().length >= 2) {
      const [demoStops, gtfsStops] = await Promise.allSettled([
        searchBusStops(value.trim()),
        searchGtfsBusStops(value.trim()),
      ]);
      setOriginSuggestions(demoStops.status === "fulfilled" ? demoStops.value : []);
      setGtfsStopSuggestions(gtfsStops.status === "fulfilled" ? gtfsStops.value : []);
    } else {
      setOriginSuggestions([]);
      setGtfsStopSuggestions([]);
    }
  };

  const handleDestinationChange = async (value: string) => {
    setDestinationInput(value);
    if (value.trim().length >= 2) {
      const [demoStops, gtfsStops] = await Promise.allSettled([
        searchBusStops(value.trim()),
        searchGtfsBusStops(value.trim()),
      ]);
      setDestSuggestions(demoStops.status === "fulfilled" ? demoStops.value : []);
      if (gtfsStops.status === "fulfilled") {
        setGtfsStopSuggestions(gtfsStops.value);
      }
    } else {
      setDestSuggestions([]);
    }
  };

  const visualizeRouteMatch = (match: RouteMatchSummary) => {
    setMapStart({
      label: match.boarding_stop.name,
      lat: match.boarding_stop.latitude,
      lng: match.boarding_stop.longitude,
    });
    setMapEnd({
      label: match.destination_stop.name,
      lat: match.destination_stop.latitude,
      lng: match.destination_stop.longitude,
    });
    setMapMarkers(
      match.intermediate_stops.map((s) => ({
        id: String(s.stop_id),
        label: `${s.name} (Stop #${s.stop_sequence})`,
        lat: s.latitude,
        lng: s.longitude,
      }))
    );
    setMapPolyline(match.polyline);
  };

  const runSearch = async (
    orig: string,
    dest: string,
    svc: (typeof SERVICE_TYPES)[number] = serviceType
  ) => {
    setSearchError(null);
    setRouteDetail(null);
    setOriginSuggestions([]);
    setDestSuggestions([]);

    if (orig.trim().length < 2 || dest.trim().length < 2) {
      setSearchError("Enter both starting and destination bus stops.");
      return;
    }

    setSearching(true);
    try {
      const [gtfsRes, demoRes] = await Promise.allSettled([
        searchGtfsBusRoutes({ origin: orig.trim(), destination: dest.trim() }),
        searchBusRoutes({
          origin: orig.trim(),
          destination: dest.trim(),
          serviceType: svc,
        }),
      ]);

      setGtfsRoutes(gtfsRes.status === "fulfilled" ? gtfsRes.value : []);

      if (demoRes.status === "fulfilled") {
        const result = demoRes.value;
        setSearchResult(result);
        if (result.direct_routes.length > 0) {
          visualizeRouteMatch(result.direct_routes[0]);
        } else if (result.alternative_routes.length > 0) {
          visualizeRouteMatch(result.alternative_routes[0].first_leg);
        }
      } else if (gtfsRes.status === "rejected" || (gtfsRes.status === "fulfilled" && gtfsRes.value.length === 0)) {
        setSearchResult(null);
        setSearchError(
          (demoRes.reason as ApiError)?.message || "No matching MTC routes found between these stops."
        );
      } else {
        setSearchResult(null);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await runSearch(originInput, destinationInput, serviceType);
  };

  const handleInspectDetails = async (routeId: number) => {
    try {
      const detail = await fetchBusRouteDetails(routeId);
      setRouteDetail(detail);
      if (detail.stops.length >= 2) {
        setMapStart({
          label: detail.stops[0].name,
          lat: detail.stops[0].latitude,
          lng: detail.stops[0].longitude,
        });
        setMapEnd({
          label: detail.stops[detail.stops.length - 1].name,
          lat: detail.stops[detail.stops.length - 1].latitude,
          lng: detail.stops[detail.stops.length - 1].longitude,
        });
        setMapMarkers(
          detail.stops.slice(1, -1).map((s) => ({
            id: String(s.stop_id),
            label: `${s.name} (#${s.stop_sequence})`,
            lat: s.latitude,
            lng: s.longitude,
          }))
        );
        setMapPolyline(detail.polyline);
      }
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could not load route details",
        message: (err as ApiError).message,
      });
    }
  };

  const handleSaveRoute = async (match: RouteMatchSummary) => {
    try {
      await saveBusRoute({
        route_id: match.route_id,
        boarding_stop_name: match.boarding_stop.name,
        destination_stop_name: match.destination_stop.name,
      });
      showToast({
        tone: "success",
        title: `Bus ${match.bus_number} saved`,
        message: "Added to your Saved Bus Routes.",
      });
      setSavedRoutes(await fetchSavedBusRoutes());
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could not save route",
        message: (err as ApiError).message,
      });
    }
  };

  const handleRemoveSavedRoute = async (routeId: number) => {
    try {
      await removeSavedBusRoute(routeId);
      setSavedRoutes((prev) => prev.filter((item) => item.route_id !== routeId));
      showToast({ tone: "info", title: "Saved route removed" });
    } catch (err) {
      showToast({
        tone: "error",
        title: "Delete failed",
        message: (err as ApiError).message,
      });
    }
  };

  const liveVehicles = useMemo(
    () => liveRouteDetail?.vehicles ?? liveOverview?.vehicles ?? [],
    [liveOverview?.vehicles, liveRouteDetail?.vehicles]
  );

  const liveBusMarkers: LiveBusMapMarker[] = useMemo(
    () =>
      liveVehicles.map((bus) => ({
        id: bus.vehicle_id,
        label: bus.route_number
          ? `${bus.route_number} (${bus.vehicle_label})`
          : bus.vehicle_label,
        popupHtml: formatBusPopupHtml(bus),
        lat: bus.latitude,
        lng: bus.longitude,
        isMatched: bus.is_matched_to_trip,
      })),
    [liveVehicles]
  );

  const selectedBus =
    liveVehicles.find((b) => b.vehicle_id === selectedBusId) ||
    liveVehicles[0] ||
    null;

  const savedIds = new Set(savedRoutes.map((s) => s.route_id));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label="RIDE · Real-Time Chennai MTC Tracking" tone="info" />
            {liveOverview && (
              <StatusBadge
                label={`${liveOverview.feed_status} · ${liveOverview.total_vehicles_received} Vehicles`}
                tone={FEED_STATUS_TONE[liveOverview.feed_status]}
                withDot
              />
            )}
          </div>
          <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
            Chennai Live Bus Tracker &amp; Route Finder
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Live MTC bus GPS positions, stop arrival predictions, and static GTFS timetables.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/fare-checker?origin=${encodeURIComponent(
              originInput
            )}&destination=${encodeURIComponent(destinationInput)}`}
          >
            <SecondaryButton leftIcon={<Calculator className="h-4 w-4" />}>
              Auto Fare Checker
            </SecondaryButton>
          </Link>
          <a
            href={liveOverview?.official_mtc_url || "https://mtcbus.tn.gov.in/"}
            target="_blank"
            rel="noopener noreferrer"
          >
            <SecondaryButton leftIcon={<ExternalLink className="h-4 w-4 text-accent-600" />}>
              Official MTC Site
            </SecondaryButton>
          </a>
        </div>
      </div>

      {/* Attribution & Live Status Banner */}
      <div
        className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border px-4 py-3.5 text-xs ${
          liveOverview?.feed_status === "LIVE"
            ? "border-emerald-200 bg-emerald-50/60 text-navy-900"
            : "border-amber-200 bg-amber-50/70 text-navy-900"
        }`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 font-semibold">
            <Radio className="h-4 w-4 shrink-0 text-accent-600" />
            <span>
              {liveOverview
                ? `${liveOverview.feed_status}: ${liveOverview.status_reason}`
                : "Checking third-party Reclaim Chennai GTFS-RT bus feed..."}
            </span>
          </div>
          <p className="text-slate-600">
            {liveOverview?.attribution ||
              "Chennai MTC / CUMTA / Chennai One source data via Reclaim Chennai (Third-party unofficial feed — not a direct official MTC API)."}
            {liveOverview?.gtfs_feed_version &&
              ` · GTFS: ${liveOverview.gtfs_feed_version}`}
          </p>
          {liveOverview && (
            <p className="text-[11px] text-slate-500">
              Latest GPS ping: {formatTimeOnly(liveOverview.latest_vehicle_timestamp)} &middot;{" "}
              Matched to routes: {liveOverview.matched_vehicles_count} &middot; Unmatched GPS:{" "}
              {liveOverview.unmatched_vehicles_count} &middot; Trip updates:{" "}
              {liveOverview.trip_updates_count} &middot; Backend refresh:{" "}
              {formatTimeOnly(liveOverview.last_successful_refresh_at)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-navy-800">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="h-3.5 w-3.5 accent-accent-600"
            />
            Auto-poll ({liveOverview?.poll_interval_seconds ?? 20}s)
          </label>
          <SecondaryButton
            className="min-h-[36px] px-3 py-1.5 text-xs"
            leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${liveLoading ? "animate-spin" : ""}`} />}
            onClick={() => void loadLiveFeed({ forceRefresh: true })}
          >
            Refresh Live
          </SecondaryButton>
        </div>
      </div>

      {liveError && (
        <ErrorState
          title="Live bus feed connection issue"
          message={`${liveError} Static GTFS timetables and ARRIVE rail/metro alternatives remain available below.`}
          onRetry={() => void loadLiveFeed({ forceRefresh: true })}
        />
      )}

      {/* Live Bus Filter & Map */}
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="min-w-0 space-y-4 lg:col-span-3">
          <form
            onSubmit={handleFilterLiveRoute}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft"
          >
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[180px] flex-1">
                <InputField
                  label="Filter Live Route Number"
                  placeholder="e.g., 21G, 52B, A1, M70, 570"
                  value={routeFilter}
                  onChange={(e) => setRouteFilter(e.target.value)}
                />
              </div>
              <PrimaryButton type="submit" loading={liveLoading}>
                Track Route
              </PrimaryButton>
              <SecondaryButton
                type="button"
                leftIcon={<LocateFixed className="h-4 w-4 text-accent-600" />}
                onClick={handleUseNearbyGps}
              >
                Nearby GPS
              </SecondaryButton>
              {(routeFilter || gpsAnchor) && (
                <SecondaryButton type="button" onClick={handleClearLiveFilter}>
                  Reset
                </SecondaryButton>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-2 text-slate-600">
                <input
                  type="checkbox"
                  checked={includeUnmatched}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIncludeUnmatched(checked);
                    void loadLiveFeed({ showUnmatched: checked });
                  }}
                  className="h-4 w-4 accent-accent-600"
                />
                Include unmatched vehicles without route IDs ({liveOverview?.unmatched_vehicles_count ?? 0})
              </label>
              <Link
                to={`/arrive?origin=${encodeURIComponent(originInput)}&destination=${encodeURIComponent(destinationInput)}`}
                className="font-semibold text-accent-700 hover:underline"
              >
                ARRIVE Metro &amp; Rail Alternatives &rarr;
              </Link>
            </div>

            {liveOverview && liveOverview.active_routes.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                <span className="text-[11px] font-semibold text-slate-500">
                  Active now:
                </span>
                {liveOverview.active_routes.slice(0, 12).map((rt) => (
                  <button
                    key={rt.route_number}
                    type="button"
                    onClick={() => handleSelectQuickRoute(rt.route_number)}
                    className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                      routeFilter.trim().toLowerCase() === rt.route_number.toLowerCase()
                        ? "border-saffron-500 bg-saffron-50 text-navy-900"
                        : "border-slate-200 bg-slate-50 text-navy-800 hover:bg-accent-50"
                    }`}
                  >
                    {rt.route_number} ({rt.live_vehicle_count})
                  </button>
                ))}
              </div>
            )}
          </form>

          <MapContainer
            title={
              liveRouteDetail
                ? `Route ${liveRouteDetail.route_number} · ${liveRouteDetail.route_name}`
                : "Live Chennai MTC Bus Positions"
            }
            subtitle={
              liveOverview?.feed_status === "UNAVAILABLE"
                ? "Live feed unavailable — static routes & stops shown when searched"
                : `Showing ${liveBusMarkers.length} bus position(s) (static pins, non-interpolated GPS)`
            }
            liveBuses={liveBusMarkers}
            startPoint={mapStart}
            endPoint={mapEnd}
            markers={mapMarkers}
            polyline={mapPolyline}
            heightClassName="h-80 sm:h-96"
          />
        </div>

        {/* Live Bus & Arrival Prediction Inspector */}
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-navy-900">
                Active Vehicles &amp; Predictions ({liveVehicles.length})
              </h2>
              {liveOverview && (
                <StatusBadge
                  label={liveOverview.feed_status}
                  tone={FEED_STATUS_TONE[liveOverview.feed_status]}
                />
              )}
            </div>

            {liveLoading && !liveOverview ? (
              <div className="mt-3">
                <LoadingIndicator label="Loading live MTC vehicles..." />
              </div>
            ) : liveVehicles.length === 0 ? (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                <p className="font-semibold text-navy-900">
                  {liveOverview?.feed_status === "UNAVAILABLE"
                    ? "Live bus positions currently unavailable"
                    : "No matching live buses on this filter"}
                </p>
                <p className="mt-1">
                  Use the static GTFS stop-to-stop search below for scheduled timetables, or check{" "}
                  <Link to="/arrive" className="font-semibold text-accent-700 underline">
                    ARRIVE Metro &amp; Rail
                  </Link>
                  .
                </p>
              </div>
            ) : (
              <div className="mt-3 max-h-60 space-y-2 overflow-y-auto pr-1">
                {liveVehicles.slice(0, 30).map((bus) => {
                  const active = selectedBus?.vehicle_id === bus.vehicle_id;
                  return (
                    <button
                      key={bus.vehicle_id}
                      type="button"
                      onClick={() => setSelectedBusId(bus.vehicle_id)}
                      className={`w-full rounded-xl border p-3 text-left text-xs transition-colors ${
                        active
                          ? "border-saffron-500 bg-saffron-50/60"
                          : "border-slate-200 bg-slate-50/50 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-navy-900">
                          {bus.is_matched_to_trip
                            ? `Bus ${bus.route_number || "?"} · ${bus.vehicle_label}`
                            : `Unmatched GPS · ${bus.vehicle_label}`}
                        </span>
                        <StatusBadge
                          label={
                            bus.prediction_status === "live_trip_update"
                              ? "Live ETA"
                              : bus.prediction_status === "scheduled_static_only"
                              ? "Scheduled"
                              : bus.is_matched_to_trip
                              ? "GPS Only"
                              : "Unmatched"
                          }
                          tone={
                            bus.prediction_status === "live_trip_update"
                              ? "success"
                              : bus.prediction_status === "scheduled_static_only"
                              ? "warning"
                              : "neutral"
                          }
                        />
                      </div>
                      <p className="mt-1 truncate text-slate-600">
                        {bus.direction_label || bus.route_name || "No trip/route metadata supplied"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        GPS: {formatTimeOnly(bus.position_timestamp)}
                        {bus.next_stops.length > 0 &&
                          ` · Next: ${bus.next_stops[0].stop_name}`}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {selectedBus && (
              <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-navy-900">
                    {selectedBus.is_matched_to_trip
                      ? `Route ${selectedBus.route_number} (${selectedBus.vehicle_label})`
                      : `Unmatched Vehicle ${selectedBus.vehicle_label}`}
                  </p>
                  <span className="text-[11px] text-slate-500">
                    {selectedBus.latitude.toFixed(4)}, {selectedBus.longitude.toFixed(4)}
                  </span>
                </div>

                {selectedBus.prediction_status === "live_trip_update" &&
                selectedBus.next_stops.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-emerald-700">
                      Live TripUpdate Stop Predictions:
                    </p>
                    {selectedBus.next_stops.map((st) => (
                      <div
                        key={`${st.stop_id}-${st.stop_sequence}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5"
                      >
                        <span className="min-w-0 truncate text-navy-900">
                          #{st.stop_sequence} {st.stop_name}
                        </span>
                        <span className="shrink-0 font-semibold text-accent-700">
                          {formatTimeOnly(st.predicted_arrival_at)} ({formatDelayLabel(st.delay_seconds)})
                        </span>
                      </div>
                    ))}
                  </div>
                ) : selectedBus.prediction_status === "scheduled_static_only" &&
                  selectedBus.scheduled_stops.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="font-semibold text-amber-800">
                      Scheduled Static GTFS Stops (Live ETA Unavailable):
                    </p>
                    {selectedBus.scheduled_stops.map((st) => (
                      <div
                        key={`${st.stop_id}-${st.stop_sequence}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5"
                      >
                        <span className="min-w-0 truncate text-navy-900">
                          #{st.stop_sequence} {st.stop_name}
                        </span>
                        <span className="shrink-0 text-slate-600">
                          Sched. {st.scheduled_departure}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-600">
                    {selectedBus.is_matched_to_trip
                      ? "No trip arrival prediction was supplied by the GTFS-RT feed for this bus."
                      : "This vehicle reported live GPS coordinates without a matched route or trip ID."}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Stop-to-Stop Search (GTFS Static Timetable + Fallback Corridor Finder) */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-navy-900">
              Stop-to-Stop Bus Finder (GTFS Static Schedules &amp; Fallback)
            </h2>
            <p className="text-xs text-slate-500">
              Uses official static GTFS timetables (`mtc.zip`) &amp; corridor transfer matching — scheduled times are never disguised as live ETAs.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-end">
          <div className="relative">
            <InputField
              label="Starting Bus Stop"
              placeholder="e.g., Chennai Central, Koyambedu, Guindy"
              value={originInput}
              onChange={(e) => void handleOriginChange(e.target.value)}
            />
            {(originSuggestions.length > 0 || gtfsStopSuggestions.length > 0) && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {originSuggestions.slice(0, 4).map((stop) => (
                  <button
                    key={`demo-o-${stop.id}`}
                    type="button"
                    onClick={() => {
                      setOriginInput(stop.name);
                      setOriginSuggestions([]);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-navy-800 hover:bg-accent-50"
                  >
                    {stop.name}
                  </button>
                ))}
                {gtfsStopSuggestions.slice(0, 4).map((gs) => (
                  <button
                    key={`gtfs-o-${gs.stop_id}`}
                    type="button"
                    onClick={() => {
                      setOriginInput(gs.stop_name);
                      setGtfsStopSuggestions([]);
                    }}
                    className="rounded-lg border border-accent-100 bg-accent-50/50 px-2.5 py-1 text-xs font-medium text-accent-700 hover:bg-accent-100"
                  >
                    {gs.stop_name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-center pb-1">
            <button
              type="button"
              onClick={() => {
                setOriginInput(destinationInput);
                setDestinationInput(originInput);
              }}
              aria-label="Swap starting and destination bus stops"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-navy-700 hover:bg-slate-100"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>
          </div>

          <div className="relative">
            <InputField
              label="Destination Bus Stop"
              placeholder="e.g., Anna University, Adyar, Tambaram"
              value={destinationInput}
              onChange={(e) => void handleDestinationChange(e.target.value)}
            />
            {destSuggestions.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {destSuggestions.slice(0, 4).map((stop) => (
                  <button
                    key={`demo-d-${stop.id}`}
                    type="button"
                    onClick={() => {
                      setDestinationInput(stop.name);
                      setDestSuggestions([]);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-navy-800 hover:bg-accent-50"
                  >
                    {stop.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {SERVICE_TYPES.map((svc) => (
              <button
                key={svc}
                type="button"
                onClick={() => setServiceType(svc)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  serviceType === svc
                    ? "bg-navy-900 text-white"
                    : "border border-slate-200 bg-slate-50 text-navy-700 hover:bg-slate-100"
                }`}
              >
                {svc}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <SecondaryButton
              type="button"
              onClick={() => {
                setOriginInput("Chennai Central");
                setDestinationInput("Anna University / CEG");
                void runSearch("Chennai Central", "Anna University / CEG", serviceType);
              }}
            >
              Central &rarr; Anna Univ
            </SecondaryButton>
            <PrimaryButton
              type="submit"
              loading={searching}
              leftIcon={<Search className="h-4 w-4" />}
            >
              Search Bus Schedules
            </PrimaryButton>
          </div>
        </div>

        {allStopHints.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 text-xs">
            <span className="font-medium text-slate-500">Major Chennai hubs:</span>
            {allStopHints
              .filter((s) => s.is_major_hub)
              .slice(0, 7)
              .map((hub) => (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => setDestinationInput(hub.name)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-navy-700 hover:bg-accent-50 hover:text-accent-700"
                >
                  {hub.name}
                </button>
              ))}
          </div>
        )}
      </form>

      {searchError && <ErrorState title="Bus route search" message={searchError} />}
      {searching && <LoadingIndicator label="Searching MTC static GTFS schedules..." />}

      {/* Static Search Results + Saved Routes */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {gtfsRoutes.length > 0 && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-navy-900">
                  GTFS Scheduled Route Matches ({gtfsRoutes.length})
                </h3>
                <StatusBadge label="Scheduled GTFS · Not Live" tone="warning" />
              </div>
              <div className="space-y-2.5">
                {gtfsRoutes.map((item, idx) => (
                  <div
                    key={`${item.route_id}-${item.direction_id}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-navy-900 px-2 py-0.5 font-bold text-white">
                          {item.route_short_name}
                        </span>
                        <span className="font-semibold text-navy-900">
                          {item.route_long_name}
                        </span>
                      </div>
                      <p className="text-slate-600">
                        {item.boarding_stop_name} ({item.scheduled_departure}) &rarr;{" "}
                        {item.destination_stop_name} ({item.scheduled_arrival})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSelectQuickRoute(item.route_short_name)}
                      className="shrink-0 rounded-lg border border-accent-600/30 bg-accent-50 px-2.5 py-1.5 font-semibold text-accent-700 hover:bg-accent-100"
                    >
                      Track Live {item.route_short_name}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {searchResult ? (
            <>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-navy-900">
                    Corridor Direct Routes ({searchResult.direct_routes.length})
                  </h3>
                  <StatusBadge label="Static Reference" tone="neutral" />
                </div>

                {searchResult.direct_routes.length === 0 ? (
                  <EmptyState
                    icon={Bus}
                    title="No direct bus route found"
                    description="Check 1-transfer alternatives below, search GTFS stops, or check Metro & Suburban Rail in ARRIVE."
                  />
                ) : (
                  searchResult.direct_routes.map((match) => (
                    <div
                      key={match.route_id}
                      className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-navy-900 px-2.5 py-0.5 text-sm font-bold text-white">
                              {match.bus_number}
                            </span>
                            <StatusBadge label={match.service_type} tone="info" />
                            <StatusBadge label="Static Schedule" tone="warning" />
                          </div>
                          <h4 className="mt-1.5 text-sm font-semibold text-navy-900">
                            {match.route_name}
                          </h4>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSelectQuickRoute(match.bus_number)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-saffron-400 bg-saffron-50 px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-saffron-100"
                          >
                            <Radio className="h-3.5 w-3.5" />
                            Live GPS
                          </button>
                          <button
                            type="button"
                            onClick={() => visualizeRouteMatch(match)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                          >
                            <Map className="h-3.5 w-3.5 text-accent-600" />
                            Map
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInspectDetails(match.route_id)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            disabled={savedIds.has(match.route_id)}
                            onClick={() => handleSaveRoute(match)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-accent-200 bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 hover:bg-accent-100 disabled:opacity-60"
                          >
                            <Bookmark className="h-3.5 w-3.5" />
                            {savedIds.has(match.route_id) ? "Saved" : "Save"}
                          </button>
                        </div>
                      </div>

                      <div className="break-words text-xs text-slate-600">
                        <p>
                          <strong>Board:</strong> {match.boarding_stop.name} &rarr;{" "}
                          <strong>Alight:</strong> {match.destination_stop.name}
                        </p>
                        <p className="mt-1">
                          <strong>Intermediate stops ({match.intermediate_stops.length}):</strong>{" "}
                          {match.intermediate_stops.length > 0
                            ? match.intermediate_stops.map((s) => s.name).join(" → ")
                            : "Non-stop segment"}
                        </p>
                        <p className="mt-1 inline-flex items-center gap-1 text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          {match.operating_hours} &middot; {match.frequency_info}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {searchResult.alternative_routes.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-navy-900">
                    Alternative 1-Transfer Routes ({searchResult.alternative_routes.length})
                  </h3>
                  {searchResult.alternative_routes.map((alt, idx) => (
                    <div
                      key={`${alt.first_leg.route_id}-${alt.second_leg.route_id}-${idx}`}
                      className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-navy-900 px-2 py-0.5 text-xs font-bold text-white">
                            {alt.first_leg.bus_number}
                          </span>
                          <span className="text-xs text-slate-500">
                            &rarr; Transfer at <strong>{alt.transfer_stop.name}</strong> &rarr;
                          </span>
                          <span className="rounded-lg bg-accent-600 px-2 py-0.5 text-xs font-bold text-white">
                            {alt.second_leg.bus_number}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => visualizeRouteMatch(alt.first_leg)}
                          className="text-xs font-semibold text-accent-700 hover:underline"
                        >
                          Show Leg 1 on Map
                        </button>
                      </div>
                      <p className="text-xs text-slate-600">{alt.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            gtfsRoutes.length === 0 && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-600 shadow-soft">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-600" />
                <span>
                  Click <strong>Search Bus Schedules</strong> to browse scheduled GTFS timetables and 1-transfer Chennai MTC corridors between any two stops, even if live GPS tracking is temporarily unavailable.
                </span>
              </div>
            )
          )}

          {routeDetail && (
            <BusRouteDetailsCard
              detail={routeDetail}
              onClose={() => setRouteDetail(null)}
            />
          )}
        </div>

        {/* Saved Bus Routes Column */}
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
          <div className="flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-accent-600" />
            <h2 className="text-sm font-semibold text-navy-900">
              Saved Bus Routes ({savedRoutes.length})
            </h2>
          </div>

          {savedRoutes.length === 0 ? (
            <p className="text-xs text-slate-500">
              Save frequently used bus routes from search results for quick access.
            </p>
          ) : (
            <div className="space-y-2">
              {savedRoutes.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectQuickRoute(item.bus_number)}
                    className="min-w-0 text-left"
                  >
                    <p className="truncate text-xs font-semibold text-navy-900">
                      {item.bus_number} &middot; {item.route_name}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {item.boarding_stop_name && item.destination_stop_name
                        ? `${item.boarding_stop_name} → ${item.destination_stop_name}`
                        : item.service_type}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveSavedRoute(item.route_id)}
                    aria-label={`Remove saved route ${item.bus_number}`}
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
