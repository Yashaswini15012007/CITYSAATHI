import { useCallback, useEffect, useState } from "react";
import {
  ArrowUpDown,
  Bookmark,
  Bus,
  Calculator,
  Compass,
  Crosshair,
  Play,
  Route,
  Save,
  Search,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { LocationSelector } from "@/components/LocationSelector";
import {
  MapContainer,
  type MapEndpoint,
  type MapMarker,
} from "@/components/MapContainer";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { PreviousJourneysPanel } from "@/features/arrive/PreviousJourneysPanel";
import { TransportAlternativesList } from "@/features/arrive/TransportAlternativesList";
import { useToast } from "@/hooks/useToast";
import { fetchSavedLocations } from "@/services/companionService";
import {
  createArrivalJourney,
  fetchJourneys,
  planArrivalJourney,
  searchArrivalPlaces,
  shareArrivalJourney,
  updateArrivalJourneyStatus,
} from "@/services/journeyService";
import {
  getTransportAlternativeKey,
  type ApiError,
  type ArrivalMode,
  type JourneyPlanResponse,
  type JourneyRecord,
  type JourneyStatus,
  type PlaceCandidate,
  type SavedLocation,
  type TransportAlternative,
} from "@/types/api";

const ARRIVE_STORAGE_KEY = "citysaathi.arrive.activeRoute.v1";

interface PersistedArriveRoute {
  plan: JourneyPlanResponse;
  selectedOptionKey: string;
}

function readPersistedRoute(): PersistedArriveRoute | null {
  try {
    const raw = sessionStorage.getItem(ARRIVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedArriveRoute;
    if (!parsed?.plan?.origin || !parsed?.plan?.destination) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function ArrivePage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const parseParamCoord = (val: string | null): number | null => {
    if (!val) return null;
    const parsed = Number.parseFloat(val);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const hasExplicitParams = Boolean(
    searchParams.get("origin") || searchParams.get("destination")
  );
  const initialPersisted = hasExplicitParams ? null : readPersistedRoute();

  const initialOriginLat = parseParamCoord(searchParams.get("originLat"));
  const initialOriginLng = parseParamCoord(searchParams.get("originLng"));
  const initialDestLat = parseParamCoord(searchParams.get("destLat"));
  const initialDestLng = parseParamCoord(searchParams.get("destLng"));

  const [originLabel, setOriginLabel] = useState(
    searchParams.get("origin") ||
      initialPersisted?.plan.origin.label ||
      "Chennai Central Railway Station"
  );
  const [originCoords, setOriginCoords] = useState<{ lat: number; lng: number } | null>(
    initialOriginLat !== null && initialOriginLng !== null
      ? { lat: initialOriginLat, lng: initialOriginLng }
      : initialPersisted
      ? {
          lat: initialPersisted.plan.origin.lat,
          lng: initialPersisted.plan.origin.lng,
        }
      : null
  );
  const [destLabel, setDestLabel] = useState(
    searchParams.get("destination") ||
      initialPersisted?.plan.destination.label ||
      ""
  );
  const [destCoords, setDestCoords] = useState<{ lat: number; lng: number } | null>(
    initialDestLat !== null && initialDestLng !== null
      ? { lat: initialDestLat, lng: initialDestLng }
      : initialPersisted
      ? {
          lat: initialPersisted.plan.destination.lat,
          lng: initialPersisted.plan.destination.lng,
        }
      : null
  );

  const [pickMode, setPickMode] = useState<"origin" | "destination" | null>(null);
  const [originResults, setOriginResults] = useState<PlaceCandidate[]>([]);
  const [destResults, setDestResults] = useState<PlaceCandidate[]>([]);
  const [searchingTarget, setSearchingTarget] = useState<"origin" | "destination" | null>(null);

  const [savedPlaces, setSavedPlaces] = useState<SavedLocation[]>([]);
  const [journeys, setJourneys] = useState<JourneyRecord[]>([]);
  const [plan, setPlan] = useState<JourneyPlanResponse | null>(
    initialPersisted?.plan ?? null
  );

  const initialAlt = initialPersisted?.plan.alternatives.find(
    (a) => getTransportAlternativeKey(a) === initialPersisted.selectedOptionKey
  ) || initialPersisted?.plan.alternatives[0];

  const [selectedOptionKey, setSelectedOptionKey] = useState<string>(
    initialAlt ? getTransportAlternativeKey(initialAlt) : "auto-0"
  );
  const [selectedMode, setSelectedMode] = useState<ArrivalMode>(
    initialAlt?.mode ?? "auto"
  );

  const [currentGpsPoint, setCurrentGpsPoint] = useState<MapEndpoint | null>(null);
  const [mapStart, setMapStart] = useState<MapEndpoint | null>(
    initialPersisted
      ? {
          label: initialPersisted.plan.origin.label,
          lat: initialPersisted.plan.origin.lat,
          lng: initialPersisted.plan.origin.lng,
        }
      : null
  );
  const [mapEnd, setMapEnd] = useState<MapEndpoint | null>(
    initialPersisted
      ? {
          label: initialPersisted.plan.destination.label,
          lat: initialPersisted.plan.destination.lat,
          lng: initialPersisted.plan.destination.lng,
        }
      : null
  );
  const [mapPolyline, setMapPolyline] = useState<Array<[number, number]>>(
    initialAlt?.polyline?.length
      ? initialAlt.polyline
      : initialPersisted?.plan.polyline || []
  );
  const [mapStops, setMapStops] = useState<MapMarker[]>(
    (initialAlt?.intermediate_stops || []).map((st, idx) => ({
      id: `stop-${idx}-${st.label}`,
      label: st.label,
      lat: st.lat,
      lng: st.lng,
    }))
  );

  const [planning, setPlanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyJourneyId, setBusyJourneyId] = useState<number | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [locs, hist] = await Promise.all([
        fetchSavedLocations(),
        fetchJourneys(),
      ]);
      setSavedPlaces(locs);
      setJourneys(hist);
    } catch (err) {
      showToast({
        tone: "warning",
        title: "Workspace sync incomplete",
        message: (err as ApiError).message || "Could not refresh saved locations.",
      });
    }
  }, [showToast]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    if (!destLabel.trim() || destCoords || savedPlaces.length === 0) return;
    const match = savedPlaces.find(
      (loc) => loc.name.trim().toLowerCase() === destLabel.trim().toLowerCase()
    );
    if (match && match.latitude !== null && match.longitude !== null) {
      setDestCoords({ lat: match.latitude, lng: match.longitude });
    }
  }, [destLabel, destCoords, savedPlaces]);

  const applyAlternativeToMap = useCallback(
    (alt: TransportAlternative, fallbackPolyline: Array<[number, number]>) => {
      const key = getTransportAlternativeKey(alt);
      setSelectedOptionKey(key);
      setSelectedMode(alt.mode);
      setMapPolyline(alt.polyline?.length ? alt.polyline : fallbackPolyline);
      setMapStops(
        (alt.intermediate_stops || []).map((st, idx) => ({
          id: `${key}-stop-${idx}`,
          label: st.label,
          lat: st.lat,
          lng: st.lng,
        }))
      );
      if (plan) {
        try {
          sessionStorage.setItem(
            ARRIVE_STORAGE_KEY,
            JSON.stringify({ plan, selectedOptionKey: key })
          );
        } catch {
          // Ignore storage quota errors
        }
      }
    },
    [plan]
  );

  const handleSearchPlaces = async (target: "origin" | "destination") => {
    const query = target === "origin" ? originLabel.trim() : destLabel.trim();
    if (!query) {
      showToast({
        tone: "warning",
        title: `Enter a ${target} location to search`,
      });
      return;
    }
    setSearchingTarget(target);
    try {
      const results = await searchArrivalPlaces(query);
      if (target === "origin") {
        setOriginResults(results);
      } else {
        setDestResults(results);
      }
      if (results.length === 0) {
        showToast({
          tone: "warning",
          title: "No matching Chennai place found",
          message: "Try a station, college, bus stop name, or pick directly on the map.",
        });
      }
    } catch (err) {
      showToast({
        tone: "error",
        title: "Place search failed",
        message: (err as ApiError).message,
      });
    } finally {
      setSearchingTarget(null);
    }
  };

  const handleSwapEndpoints = () => {
    const prevOrigLabel = originLabel;
    const prevOrigCoords = originCoords;
    const prevDestLabel = destLabel;
    const prevDestCoords = destCoords;

    setOriginLabel(prevDestLabel);
    setOriginCoords(prevDestCoords);
    setDestLabel(prevOrigLabel);
    setDestCoords(prevOrigCoords);
    setOriginResults([]);
    setDestResults([]);
    setPlan(null);
    setMapPolyline([]);
    setMapStops([]);
    setRouteError(null);
    setMapStart(
      prevDestCoords
        ? { label: prevDestLabel, lat: prevDestCoords.lat, lng: prevDestCoords.lng }
        : null
    );
    setMapEnd(
      prevOrigCoords
        ? { label: prevOrigLabel, lat: prevOrigCoords.lat, lng: prevOrigCoords.lng }
        : null
    );
  };

  const handleDetectGps = () => {
    if (!("geolocation" in navigator)) {
      setRouteError("GPS geolocation is unavailable in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        const gpsEndpoint = { label: "Current Location (GPS)", lat, lng };
        setOriginLabel(`Current GPS (${lat}, ${lng})`);
        setOriginCoords({ lat, lng });
        setCurrentGpsPoint(gpsEndpoint);
        setMapStart(gpsEndpoint);
        setOriginResults([]);
        setRouteError(null);
        showToast({
          tone: "success",
          title: "Current location detected",
          message: `${lat}, ${lng}`,
        });
      },
      (err) => {
        const msg =
          err.code === 1
            ? "Location permission denied. Enter your starting point manually, search stations, or pick on the map."
            : "GPS location is currently unavailable. Enter a starting point manually.";
        setRouteError(msg);
        showToast({
          tone: "warning",
          title: "GPS detection failed",
          message: msg,
        });
      },
      { timeout: 8000 }
    );
  };

  const handleMapClick = (lat: number, lng: number) => {
    if (!pickMode) return;
    const roundedLat = Number(lat.toFixed(5));
    const roundedLng = Number(lng.toFixed(5));
    const label = `Map Pin (${roundedLat}, ${roundedLng})`;

    if (pickMode === "origin") {
      setOriginLabel(label);
      setOriginCoords({ lat: roundedLat, lng: roundedLng });
      setMapStart({ label, lat: roundedLat, lng: roundedLng });
      setOriginResults([]);
    } else {
      setDestLabel(label);
      setDestCoords({ lat: roundedLat, lng: roundedLng });
      setMapEnd({ label, lat: roundedLat, lng: roundedLng });
      setDestResults([]);
    }
    setPickMode(null);
    showToast({
      tone: "info",
      title: `Selected ${pickMode} on map`,
      message: `${roundedLat}, ${roundedLng}`,
    });
  };

  const runPlanRequest = async (
    orig: { label: string; lat?: number | null; lng?: number | null },
    dest: { label: string; lat?: number | null; lng?: number | null }
  ) => {
    setRouteError(null);
    setPlanning(true);
    try {
      const response = await planArrivalJourney(orig, dest);
      setPlan(response);
      setOriginLabel(response.origin.label);
      setOriginCoords({ lat: response.origin.lat, lng: response.origin.lng });
      setDestLabel(response.destination.label);
      setDestCoords({
        lat: response.destination.lat,
        lng: response.destination.lng,
      });

      const primaryAlt = response.alternatives[0];
      const primaryKey = primaryAlt ? getTransportAlternativeKey(primaryAlt) : "auto-0";
      setSelectedOptionKey(primaryKey);
      setSelectedMode(primaryAlt?.mode ?? "auto");
      setMapStart({
        label: response.origin.label,
        lat: response.origin.lat,
        lng: response.origin.lng,
      });
      setMapEnd({
        label: response.destination.label,
        lat: response.destination.lat,
        lng: response.destination.lng,
      });
      setMapPolyline(
        primaryAlt?.polyline?.length ? primaryAlt.polyline : response.polyline
      );
      setMapStops(
        (primaryAlt?.intermediate_stops || []).map((st, idx) => ({
          id: `${primaryKey}-stop-${idx}`,
          label: st.label,
          lat: st.lat,
          lng: st.lng,
        }))
      );
      try {
        sessionStorage.setItem(
          ARRIVE_STORAGE_KEY,
          JSON.stringify({ plan: response, selectedOptionKey: primaryKey })
        );
      } catch {
        // Ignore storage quota errors
      }
    } catch (err) {
      const apiErr = err as ApiError;
      setPlan(null);
      setMapPolyline([]);
      setMapStops([]);
      setRouteError(
        apiErr.message ||
          "Unable to compute route. Verify origin/destination or retry later."
      );
    } finally {
      setPlanning(false);
    }
  };

  const handlePlanJourney = async () => {
    if (!originLabel.trim() || !destLabel.trim()) {
      setRouteError("Please enter both a starting point and a destination.");
      return;
    }
    await runPlanRequest(
      {
        label: originLabel.trim(),
        lat: originCoords?.lat,
        lng: originCoords?.lng,
      },
      {
        label: destLabel.trim(),
        lat: destCoords?.lat,
        lng: destCoords?.lng,
      }
    );
  };

  const handleDemoRoute = async () => {
    const orig = {
      label: "Chennai Central Railway Station",
      lat: 13.0827,
      lng: 80.2707,
    };
    const dest = {
      label: "Anna University / Guindy Hostel Zone",
      lat: 13.0108,
      lng: 80.2354,
    };
    setOriginLabel(orig.label);
    setOriginCoords({ lat: orig.lat, lng: orig.lng });
    setDestLabel(dest.label);
    setDestCoords({ lat: dest.lat, lng: dest.lng });
    await runPlanRequest(orig, dest);
  };

  const activeAlt = plan?.alternatives.find(
    (a) => getTransportAlternativeKey(a) === selectedOptionKey
  );

  const handlePersistJourney = async (status: "Planned" | "In Progress") => {
    if (!plan) return;
    setSaving(true);
    try {
      await createArrivalJourney({
        origin_label: plan.origin.label,
        origin_lat: plan.origin.lat,
        origin_lng: plan.origin.lng,
        destination_label: plan.destination.label,
        destination_lat: plan.destination.lat,
        destination_lng: plan.destination.lng,
        selected_mode: selectedMode,
        journey_status: status,
        distance_km: activeAlt?.distance_km ?? plan.distance_km,
        duration_minutes: activeAlt?.duration_minutes ?? null,
        route_source: plan.route_source,
        polyline: activeAlt?.polyline?.length ? activeAlt.polyline : plan.polyline,
      });
      showToast({
        tone: "success",
        title: status === "In Progress" ? "Journey started" : "Journey saved",
        message: "Added to your Saved & Previous Journeys and Trip History.",
      });
      await loadWorkspaceData();
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could not save journey",
        message: (err as ApiError).message,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusUpdate = async (journeyId: number, status: JourneyStatus) => {
    setBusyJourneyId(journeyId);
    try {
      await updateArrivalJourneyStatus(journeyId, status);
      showToast({ tone: "success", title: `Journey marked as ${status}` });
      await loadWorkspaceData();
    } catch (err) {
      showToast({
        tone: "error",
        title: "Status update failed",
        message: (err as ApiError).message,
      });
    } finally {
      setBusyJourneyId(null);
    }
  };

  const handleShareJourney = async (journeyId: number) => {
    setBusyJourneyId(journeyId);
    try {
      const share = await shareArrivalJourney(journeyId);
      showToast({
        tone: "success",
        title: "Journey shared",
        message: share.message,
      });
      await loadWorkspaceData();
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could not share journey",
        message: (err as ApiError).message,
      });
    } finally {
      setBusyJourneyId(null);
    }
  };

  const handleViewJourneyOnMap = (journey: JourneyRecord) => {
    setMapStart({
      label: journey.origin_label,
      lat: journey.origin_lat,
      lng: journey.origin_lng,
    });
    setMapEnd({
      label: journey.destination_label,
      lat: journey.destination_lat,
      lng: journey.destination_lng,
    });
    setMapPolyline(journey.polyline || []);
    setMapStops([]);
  };

  const displayDistance = activeAlt?.distance_km ?? plan?.distance_km ?? null;
  const displayDuration = activeAlt?.duration_minutes ?? plan?.duration_minutes ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <StatusBadge label="ARRIVE · Smart Journey Planner" tone="info" />
          <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
            Smart Arrival Journey Planner
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Plan verified OSRM road/walk/bike routes and GTFS Chennai transit options from stations or GPS to colleges and hostels.
          </p>
        </div>
        <SecondaryButton
          onClick={handleDemoRoute}
          leftIcon={<Compass className="h-4 w-4 text-accent-600" />}
        >
          Demo: Chennai Central &rarr; Guindy Hostel
        </SecondaryButton>
      </div>

      {routeError && (
        <ErrorState
          title="Journey planning issue"
          message={routeError}
          onRetry={handlePlanJourney}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft lg:col-span-2">
          {/* Origin Controls */}
          <div className="space-y-2">
            <LocationSelector
              label="Starting Location (Origin)"
              value={originLabel}
              onChange={(val) => {
                setOriginLabel(val);
                setOriginCoords(null);
              }}
              placeholder="Search station, bus stop, or use GPS"
              allowCurrentLocation
              onUseCurrentLocation={handleDetectGps}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSearchPlaces("origin")}
                disabled={searchingTarget === "origin"}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-navy-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <Search className="h-3.5 w-3.5 text-brand-600" />
                {searchingTarget === "origin" ? "Searching..." : "Search Origin"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setPickMode((prev) => (prev === "origin" ? null : "origin"))
                }
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  pickMode === "origin"
                    ? "border-amber-500 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-slate-50 text-navy-700 hover:bg-slate-100"
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                {pickMode === "origin" ? "Click Map for Origin..." : "Pick Origin on Map"}
              </button>
            </div>
          </div>

          {originResults.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Origin Matches
              </p>
              <div className="space-y-1">
                {originResults.map((candidate) => (
                  <button
                    key={`orig-${candidate.label}-${candidate.lat}`}
                    type="button"
                    onClick={() => {
                      setOriginLabel(candidate.label);
                      setOriginCoords({ lat: candidate.lat, lng: candidate.lng });
                      setMapStart({
                        label: candidate.label,
                        lat: candidate.lat,
                        lng: candidate.lng,
                      });
                      setOriginResults([]);
                    }}
                    className="block w-full rounded-lg bg-white px-2.5 py-2 text-left text-xs text-navy-800 hover:bg-accent-50"
                  >
                    <span className="font-semibold">{candidate.label}</span>
                    <span className="block text-[10px] text-slate-500">
                      {candidate.source} ({candidate.lat.toFixed(4)}, {candidate.lng.toFixed(4)})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Swap Origin & Destination */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleSwapEndpoints}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-navy-800 hover:bg-accent-50 hover:text-accent-700"
            >
              <ArrowUpDown className="h-3.5 w-3.5 text-accent-600" />
              Swap Origin &amp; Destination
            </button>
          </div>

          {/* Destination Controls */}
          <div className="space-y-2">
            <LocationSelector
              label="Destination (College / Hostel / Hub)"
              value={destLabel}
              onChange={(val) => {
                setDestLabel(val);
                setDestCoords(null);
              }}
              placeholder="e.g., Saveetha University, Airport, Tambaram"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSearchPlaces("destination")}
                disabled={searchingTarget === "destination"}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-navy-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <Search className="h-3.5 w-3.5 text-brand-600" />
                {searchingTarget === "destination" ? "Searching..." : "Search Destination"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setPickMode((prev) =>
                    prev === "destination" ? null : "destination"
                  )
                }
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                  pickMode === "destination"
                    ? "border-amber-500 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-slate-50 text-navy-700 hover:bg-slate-100"
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                {pickMode === "destination"
                  ? "Click Map for Destination..."
                  : "Pick Destination on Map"}
              </button>
            </div>
          </div>

          {destResults.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Destination Matches
              </p>
              <div className="space-y-1">
                {destResults.map((candidate) => (
                  <button
                    key={`dest-${candidate.label}-${candidate.lat}`}
                    type="button"
                    onClick={() => {
                      setDestLabel(candidate.label);
                      setDestCoords({ lat: candidate.lat, lng: candidate.lng });
                      setMapEnd({
                        label: candidate.label,
                        lat: candidate.lat,
                        lng: candidate.lng,
                      });
                      setDestResults([]);
                    }}
                    className="block w-full rounded-lg bg-white px-2.5 py-2 text-left text-xs text-navy-800 hover:bg-accent-50"
                  >
                    <span className="font-semibold">{candidate.label}</span>
                    <span className="block text-[10px] text-slate-500">
                      {candidate.source} ({candidate.lat.toFixed(4)}, {candidate.lng.toFixed(4)})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {savedPlaces.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-100 pt-3">
              <span className="flex items-center gap-1 text-xs font-medium text-slate-500">
                <Bookmark className="h-3.5 w-3.5 text-accent-600" />
                Set destination from Saved Places:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {savedPlaces.slice(0, 6).map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => {
                      setDestLabel(loc.name);
                      if (loc.latitude !== null && loc.longitude !== null) {
                        setDestCoords({ lat: loc.latitude, lng: loc.longitude });
                        setMapEnd({
                          label: loc.name,
                          lat: loc.latitude,
                          lng: loc.longitude,
                        });
                      } else {
                        setDestCoords(null);
                      }
                    }}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-navy-700 hover:border-accent-500 hover:bg-accent-50 hover:text-accent-700"
                  >
                    {loc.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <PrimaryButton
            fullWidth
            loading={planning}
            onClick={handlePlanJourney}
            leftIcon={<Route className="h-4 w-4" />}
          >
            Find Arrival Route
          </PrimaryButton>
        </div>

        <div className="space-y-4 lg:col-span-3">
          <MapContainer
            title="ARRIVE Route Map"
            subtitle={
              plan
                ? `${displayDistance !== null ? `${displayDistance} km` : "Station pair"}${
                    displayDuration !== null ? ` · Est. ${displayDuration} min` : ""
                  } (${plan.route_source})`
                : "Select origin and destination to display full route geometry"
            }
            startPoint={mapStart}
            endPoint={mapEnd}
            currentLocation={currentGpsPoint}
            markers={mapStops}
            polyline={mapPolyline}
            onMapClick={handleMapClick}
            pickModeLabel={
              pickMode === "origin"
                ? "Click map to set Origin"
                : pickMode === "destination"
                ? "Click map to set Destination"
                : null
            }
            heightClassName="h-72 sm:h-80"
          />

          {planning ? (
            <LoadingIndicator label="Resolving locations & calculating real route geometry..." />
          ) : plan ? (
            <>
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:flex-row sm:items-center">
                <div className="space-y-0.5 text-sm">
                  <p className="font-semibold text-navy-900">
                    {displayDistance !== null ? `${displayDistance} km` : "Verified Stations"}
                    {displayDuration !== null ? ` · Est. ${displayDuration} min` : ""}
                  </p>
                  <p className="text-xs text-slate-600">
                    {plan.origin.label} ({plan.origin.lat.toFixed(4)}, {plan.origin.lng.toFixed(4)}) &rarr;{" "}
                    {plan.destination.label} ({plan.destination.lat.toFixed(4)}, {plan.destination.lng.toFixed(4)})
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/ride?origin=${encodeURIComponent(originLabel)}&destination=${encodeURIComponent(destLabel)}`}
                  >
                    <SecondaryButton leftIcon={<Bus className="h-4 w-4 text-accent-600" />}>
                      Search Buses (RIDE)
                    </SecondaryButton>
                  </Link>
                  <Link to={`/fare-checker?distance=${displayDistance ?? plan.distance_km}`}>
                    <SecondaryButton leftIcon={<Calculator className="h-4 w-4 text-brand-600" />}>
                      Check Auto Fare
                    </SecondaryButton>
                  </Link>
                  <Link
                    to={`/talk?distance=${displayDistance ?? plan.distance_km}&origin=${encodeURIComponent(
                      originLabel
                    )}&destination=${encodeURIComponent(destLabel)}&draft=${encodeURIComponent(
                      `Please take me to ${destLabel}. How much will it cost?`
                    )}`}
                  >
                    <SecondaryButton leftIcon={<Route className="h-4 w-4 text-accent-600" />}>
                      Talk to Driver (TALK)
                    </SecondaryButton>
                  </Link>
                  <SecondaryButton
                    disabled={saving}
                    onClick={() => handlePersistJourney("Planned")}
                    leftIcon={<Save className="h-4 w-4" />}
                  >
                    Save Journey
                  </SecondaryButton>
                  <PrimaryButton
                    loading={saving}
                    onClick={() => handlePersistJourney("In Progress")}
                    leftIcon={<Play className="h-4 w-4" />}
                  >
                    Start Journey
                  </PrimaryButton>
                </div>
              </div>

              <TransportAlternativesList
                alternatives={plan.alternatives}
                selectedOptionKey={selectedOptionKey}
                onSelectAlternative={(alt) =>
                  applyAlternativeToMap(alt, alt.mode === "auto" ? plan.polyline : [])
                }
              />
            </>
          ) : (
            <EmptyState
              icon={Route}
              title="Ready to plan your arrival"
              description="Enter starting station/GPS and destination, search Chennai stops or landmarks, or click Demo: Chennai Central → Guindy Hostel."
            />
          )}
        </div>
      </div>

      <PreviousJourneysPanel
        journeys={journeys}
        onViewOnMap={handleViewJourneyOnMap}
        onChangeStatus={handleStatusUpdate}
        onShare={handleShareJourney}
        busyId={busyJourneyId}
      />
    </div>
  );
}
