import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Flame,
  Info,
  MapPin,
  ShieldAlert,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { InputField } from "@/components/InputField";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { MapContainer, type HeatmapPoint, type MapMarker } from "@/components/MapContainer";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/hooks/useToast";
import { calculateAutoFare } from "@/services/fareService";
import {
  fetchHeatmapReports,
  fetchMyOverchargeReports,
  submitOverchargeReport,
} from "@/services/heatmapService";
import type {
  AnonymizedOverchargeReport,
  ApiError,
  HeatmapOverviewResponse,
  ModerationStatus,
} from "@/types/api";

interface HubPreset {
  locationName: string;
  area: string;
  lat: number;
  lng: number;
  sampleKm: number;
}

const CHENNAI_HUB_PRESETS: HubPreset[] = [
  {
    locationName: "Chennai Central Auto Stand",
    area: "Chennai Central",
    lat: 13.0827,
    lng: 80.2707,
    sampleKm: 6.0,
  },
  {
    locationName: "Koyambedu CMBT Main Gate",
    area: "Koyambedu",
    lat: 13.0694,
    lng: 80.205,
    sampleKm: 8.5,
  },
  {
    locationName: "Guindy Railway & Metro Exit",
    area: "Guindy",
    lat: 13.0085,
    lng: 80.2127,
    sampleKm: 3.5,
  },
  {
    locationName: "Egmore Station North Exit",
    area: "Egmore",
    lat: 13.0732,
    lng: 80.2609,
    sampleKm: 5.0,
  },
  {
    locationName: "Velachery Bus Terminus",
    area: "Velachery",
    lat: 12.9791,
    lng: 80.2214,
    sampleKm: 4.5,
  },
];

function getTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getCurrentTimeHm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

function getStatusBadgeProps(status: ModerationStatus): {
  label: string;
  tone: "warning" | "success" | "error";
} {
  if (status === "reviewed") {
    return { label: "Reviewed", tone: "success" };
  }
  if (status === "rejected") {
    return { label: "Rejected", tone: "error" };
  }
  return { label: "Unverified · Not Confirmed", tone: "warning" };
}

export function HeatmapPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [overview, setOverview] = useState<HeatmapOverviewResponse | null>(null);
  const [myReports, setMyReports] = useState<AnonymizedOverchargeReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [areaFilter, setAreaFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | "unverified" | "reviewed">("");

  // Submission form state
  const [locationName, setLocationName] = useState("");
  const [area, setArea] = useState(searchParams.get("area") || "");
  const [latitude, setLatitude] = useState("13.0827");
  const [longitude, setLongitude] = useState("80.2707");
  const [distanceKm, setDistanceKm] = useState(searchParams.get("distance") || "6.0");
  const [estimatedFare, setEstimatedFare] = useState(
    searchParams.get("estimatedFare") || "155"
  );
  const [driverQuotedFare, setDriverQuotedFare] = useState(
    searchParams.get("quotedFare") || ""
  );
  const [incidentDate, setIncidentDate] = useState(getTodayIso());
  const [description, setDescription] = useState("");
  const [evidenceNote, setEvidenceNote] = useState("");
  const [pickOnMap, setPickOnMap] = useState(false);

  const [estimatingFare, setEstimatingFare] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadHeatmap = useCallback(
    async (
      nextArea = areaFilter,
      nextStart = startDate,
      nextEnd = endDate,
      nextStatus = statusFilter
    ) => {
      setLoading(true);
      setError(null);
      try {
        const [heatmapRes, mineRes] = await Promise.allSettled([
          fetchHeatmapReports({
            area: nextArea || undefined,
            start_date: nextStart || undefined,
            end_date: nextEnd || undefined,
            status: nextStatus || undefined,
          }),
          fetchMyOverchargeReports(),
        ]);

        if (heatmapRes.status === "rejected") {
          throw heatmapRes.reason;
        }
        setOverview(heatmapRes.value);
        if (mineRes.status === "fulfilled") {
          setMyReports(mineRes.value);
        }
      } catch (err) {
        const apiErr = err as ApiError;
        setError(apiErr.message || "Unable to load Chennai overcharge heatmap data.");
      } finally {
        setLoading(false);
      }
    },
    [areaFilter, endDate, startDate, statusFilter]
  );

  useEffect(() => {
    void loadHeatmap("", "", "", "");
    // Initial load without filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const heatmapPoints: HeatmapPoint[] = useMemo(() => {
    if (!overview) return [];
    return overview.hotspots.map((spot) => ({
      lat: spot.latitude,
      lng: spot.longitude,
      intensity: spot.intensity,
      label: spot.area,
      count: spot.report_count,
      avgExcess: spot.avg_excess_amount,
    }));
  }, [overview]);

  const pinMarkers: MapMarker[] = useMemo(() => {
    const lat = Number.parseFloat(latitude);
    const lng = Number.parseFloat(longitude);
    if (!pickOnMap || Number.isNaN(lat) || Number.isNaN(lng)) {
      return [];
    }
    return [
      {
        id: "selected-report-pin",
        label: locationName.trim() || "Selected Report Pin",
        lat,
        lng,
      },
    ];
  }, [latitude, locationName, longitude, pickOnMap]);

  const computedDifference = useMemo(() => {
    const est = Number.parseFloat(estimatedFare);
    const quoted = Number.parseFloat(driverQuotedFare);
    if (Number.isNaN(est) || Number.isNaN(quoted)) {
      return null;
    }
    return Number((quoted - est).toFixed(2));
  }, [driverQuotedFare, estimatedFare]);

  const handleApplyFilters = (event: FormEvent) => {
    event.preventDefault();
    void loadHeatmap(areaFilter, startDate, endDate, statusFilter);
  };

  const handleClearFilters = () => {
    setAreaFilter("");
    setStartDate("");
    setEndDate("");
    setStatusFilter("");
    void loadHeatmap("", "", "", "");
  };

  const handleApplyPreset = (preset: HubPreset) => {
    setLocationName(preset.locationName);
    setArea(preset.area);
    setLatitude(String(preset.lat));
    setLongitude(String(preset.lng));
    setDistanceKm(String(preset.sampleKm));
    showToast({
      title: `Pinned ${preset.area}`,
      message: "Preset coordinates loaded into the report form.",
      tone: "info",
    });
  };

  const handleMapClick = (lat: number, lng: number) => {
    if (!pickOnMap) return;
    setLatitude(lat.toFixed(5));
    setLongitude(lng.toFixed(5));
    showToast({
      title: "Map pin updated",
      message: `Coordinates set to ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      tone: "success",
    });
  };

  const handleEstimateFare = async () => {
    const km = Number.parseFloat(distanceKm);
    if (Number.isNaN(km) || km <= 0) {
      setSubmitError("Enter a valid positive travel distance before estimating fare.");
      return;
    }
    setEstimatingFare(true);
    setSubmitError(null);
    try {
      const calc = await calculateAutoFare({
        distance_km: km,
        journey_date: incidentDate || getTodayIso(),
        journey_time: getCurrentTimeHm(),
        state: "Tamil Nadu",
      });
      setEstimatedFare(String(calc.estimated_fare));
      showToast({
        title: `Estimated tariff fare: Rs.${calc.estimated_fare}`,
        message: `Calculated for ${calc.distance_km} km in Tamil Nadu`,
        tone: "info",
      });
    } catch (err) {
      const apiErr = err as ApiError;
      setSubmitError(apiErr.message || "Could not estimate tariff fare.");
    } finally {
      setEstimatingFare(false);
    }
  };

  const handleSubmitReport = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError(null);

    const lat = Number.parseFloat(latitude);
    const lng = Number.parseFloat(longitude);
    const km = Number.parseFloat(distanceKm);
    const est = Number.parseFloat(estimatedFare);
    const quoted = Number.parseFloat(driverQuotedFare);

    if (!locationName.trim() || !area.trim()) {
      setSubmitError("Location name and area are required.");
      return;
    }
    if (
      Number.isNaN(lat) ||
      Number.isNaN(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      setSubmitError("Latitude must be between -90 and 90 and longitude between -180 and 180.");
      return;
    }
    if (Number.isNaN(km) || km <= 0 || Number.isNaN(est) || est <= 0 || Number.isNaN(quoted) || quoted <= 0) {
      setSubmitError("Distance, estimated fare, and driver quote must be positive numbers.");
      return;
    }
    if (quoted <= est) {
      setSubmitError("Driver quoted fare must exceed estimated fare to report an overcharge.");
      return;
    }
    if (description.trim().length < 10) {
      setSubmitError("Please enter a brief description (at least 10 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitOverchargeReport({
        location_name: locationName.trim(),
        area: area.trim(),
        latitude: lat,
        longitude: lng,
        distance_km: km,
        estimated_fare: est,
        driver_quoted_fare: quoted,
        description: description.trim(),
        evidence_note: evidenceNote.trim() || null,
        incident_date: incidentDate || null,
      });

      showToast({
        title: `Report #${created.id} submitted as Unverified`,
        message: `${created.area} (+Rs.${created.difference_amount}) added to heatmap.`,
        tone: "success",
      });
      setDriverQuotedFare("");
      setDescription("");
      setEvidenceNote("");
      setPickOnMap(false);
      await loadHeatmap(areaFilter, startDate, endDate, statusFilter);
    } catch (err) {
      const apiErr = err as ApiError;
      const msg = apiErr.message || "Failed to submit overcharge report.";
      setSubmitError(msg);
      showToast({
        title: "Submission rejected",
        message: msg,
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <StatusBadge label="Safety Insights · Overcharge Heatmap" tone="warning" />
          <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
            Chennai Overcharge Heatmap
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Anonymized student fare reports around transit hubs and campus corridors.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label="Low Excess" tone="success" withDot />
          <StatusBadge label="Moderate Markup" tone="warning" withDot />
          <StatusBadge label="High Overcharge" tone="error" withDot />
        </div>
      </div>

      {/* Verification & Privacy Disclaimer */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-950"
      >
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div className="space-y-1">
          <p className="font-semibold text-navy-900">
            Crowdsourced Advisory Notice & Privacy Guardrails
          </p>
          <p className="text-slate-700">
            {overview?.disclaimer ||
              "Reports default to 'Unverified' until reviewed by moderation. Individual reports are self-reported observations and are not treated as confirmed incidents. No student details or driver/vehicle identifiers are collected or shown."}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <form
        onSubmit={handleApplyFilters}
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:grid-cols-2 lg:grid-cols-5"
      >
        <div>
          <label htmlFor="heatmap-area-filter" className="block text-xs font-semibold text-navy-800">
            Filter Area
          </label>
          <input
            id="heatmap-area-filter"
            type="text"
            list="heatmap-area-suggestions"
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            placeholder="e.g. Chennai Central, Guindy"
            className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-navy-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
          <datalist id="heatmap-area-suggestions">
            {(overview?.available_areas ?? []).map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="heatmap-start-date" className="block text-xs font-semibold text-navy-800">
            From Date
          </label>
          <input
            id="heatmap-start-date"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-navy-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
        </div>

        <div>
          <label htmlFor="heatmap-end-date" className="block text-xs font-semibold text-navy-800">
            To Date
          </label>
          <input
            id="heatmap-end-date"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-navy-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
        </div>

        <div>
          <label htmlFor="heatmap-status-filter" className="block text-xs font-semibold text-navy-800">
            Moderation Status
          </label>
          <select
            id="heatmap-status-filter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "" | "unverified" | "reviewed")
            }
            className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-navy-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          >
            <option value="">All Active Reports</option>
            <option value="unverified">Unverified Only</option>
            <option value="reviewed">Reviewed Only</option>
          </select>
        </div>

        <div className="flex items-end gap-2">
          <PrimaryButton type="submit" fullWidth loading={loading}>
            Apply Filters
          </PrimaryButton>
          <SecondaryButton type="button" onClick={handleClearFilters}>
            Clear
          </SecondaryButton>
        </div>
      </form>

      {/* Summary Stats */}
      {overview && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Active Reports
            </p>
            <p className="mt-1 text-2xl font-bold text-navy-900">{overview.total_reports}</p>
            <p className="mt-0.5 text-xs text-slate-600">Across filtered area & dates</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-soft">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
              Unverified Reports
            </p>
            <p className="mt-1 text-2xl font-bold text-navy-900">{overview.unverified_reports}</p>
            <p className="mt-0.5 text-xs text-slate-600">Pending moderation review</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-soft">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              Reviewed Reports
            </p>
            <p className="mt-1 text-2xl font-bold text-navy-900">{overview.reviewed_reports}</p>
            <p className="mt-0.5 text-xs text-slate-600">Screened by moderators</p>
          </div>
          <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 shadow-soft">
            <p className="text-xs font-semibold uppercase tracking-wide text-rose-800">
              Avg Fare Excess
            </p>
            <p className="mt-1 text-2xl font-bold text-navy-900">
              ₹{overview.avg_excess_amount}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">Mean quote minus estimate</p>
          </div>
        </div>
      )}

      {error && <ErrorState message={error} onRetry={() => void loadHeatmap()} />}

      {/* Main Grid: Map + Hotspots vs Submission Form */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <MapContainer
            title="Overcharge Density Map"
            subtitle="Leaflet heatmap layer + clickable area clusters (no driver IDs shown)"
            heatmapPoints={heatmapPoints}
            markers={pinMarkers}
            onMapClick={handleMapClick}
            pickModeLabel={pickOnMap ? "Click map to set report pin" : null}
            heightClassName="h-80 sm:h-96"
          />

          {/* Hotspot Comparison Summaries */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame className="h-5 w-5 text-rose-600" />
                <h2 className="text-base font-bold text-navy-900">
                  Area Hotspot Fare Comparisons
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                {overview?.hotspots.length ?? 0} area cluster(s)
              </span>
            </div>

            {loading && !overview ? (
              <LoadingIndicator label="Loading heatmap hotspots..." />
            ) : !overview || overview.hotspots.length === 0 ? (
              <EmptyState
                icon={Flame}
                title="No overcharge reports match these filters"
                description="Try clearing the date/area filter or submit the first anonymized fare comparison using the form."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {overview.hotspots.map((spot) => (
                  <div
                    key={spot.area}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-navy-900">{spot.area}</h3>
                        <p className="text-xs text-slate-600">
                          {spot.report_count} report(s) · {spot.reviewed_count} reviewed /{" "}
                          {spot.unverified_count} unverified
                        </p>
                      </div>
                      <StatusBadge
                        label={spot.is_confirmed_pattern ? "Reviewed Pattern" : "Unverified"}
                        tone={spot.is_confirmed_pattern ? "info" : "warning"}
                      />
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg bg-white p-2.5 text-center text-xs sm:grid-cols-3">
                      <div>
                        <p className="text-slate-500">Avg Est.</p>
                        <p className="font-semibold text-navy-900">₹{spot.avg_estimated_fare}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Avg Quote</p>
                        <p className="font-semibold text-rose-700">₹{spot.avg_quoted_fare}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Avg Excess</p>
                        <p className="font-bold text-amber-700">+₹{spot.avg_excess_amount}</p>
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-slate-600">{spot.status_label}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Anonymized Reports Feed */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
            <h2 className="mb-4 text-base font-bold text-navy-900">
              Recent Anonymized Reports
            </h2>
            {!overview || overview.reports.length === 0 ? (
              <p className="text-sm text-slate-600">
                No anonymized reports found for the selected filter criteria.
              </p>
            ) : (
              <div className="space-y-3">
                {overview.reports.map((report) => {
                  const badge = getStatusBadgeProps(report.moderation_status);
                  return (
                    <article
                      key={report.id}
                      className="rounded-xl border border-slate-200 p-4 transition-colors hover:border-slate-300"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-navy-900">
                              {report.location_name}
                            </h3>
                            <StatusBadge label={badge.label} tone={badge.tone} />
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {report.area} · {report.distance_km} km · Incident date:{" "}
                            {report.incident_date}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-rose-700">
                            +₹{report.difference_amount} excess
                          </p>
                          <p className="text-xs text-slate-600">
                            Est. ₹{report.estimated_fare} vs Quoted ₹{report.driver_quoted_fare}
                          </p>
                        </div>
                      </div>
                      <p className="mt-2 text-sm text-slate-700">{report.description}</p>
                      {report.evidence_note && (
                        <p className="mt-1.5 text-xs text-slate-500">
                          Note: {report.evidence_note}
                        </p>
                      )}
                      <p className="mt-2 text-[11px] font-medium text-slate-500">
                        {report.incident_badge}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Submission Form Column */}
        <div className="space-y-6">
          <form
            onSubmit={handleSubmitReport}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft"
          >
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-navy-900">
                  Report Auto Overcharge
                </h2>
                <p className="text-xs text-slate-600">
                  All submissions start as Unverified and exclude personal or vehicle identifiers.
                </p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-navy-800">
                Quick Chennai Transit Hub Presets
              </p>
              <div className="flex flex-wrap gap-1.5">
                {CHENNAI_HUB_PRESETS.map((preset) => (
                  <button
                    key={preset.area}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-navy-800 hover:border-accent-500 hover:bg-accent-50"
                  >
                    {preset.area}
                  </button>
                ))}
              </div>
            </div>

            <InputField
              label="Location / Boarding Point"
              placeholder="e.g. Chennai Central Gate 2"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              required
            />

            <InputField
              label="Area / Neighbourhood"
              placeholder="e.g. Chennai Central, Koyambedu, Guindy"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              required
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <InputField
                label="Latitude"
                type="number"
                step="0.00001"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                required
              />
              <InputField
                label="Longitude"
                type="number"
                step="0.00001"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                required
              />
            </div>

            <SecondaryButton
              type="button"
              fullWidth
              leftIcon={<MapPin className="h-4 w-4" />}
              onClick={() => setPickOnMap((prev) => !prev)}
            >
              {pickOnMap ? "Done Picking Pin on Map" : "Pick Pin on Heatmap"}
            </SecondaryButton>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <InputField
                label="Distance (km)"
                type="number"
                step="0.1"
                min="0.1"
                value={distanceKm}
                onChange={(e) => setDistanceKm(e.target.value)}
                required
              />
              <InputField
                label="Incident Date"
                type="date"
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <InputField
                  label="Estimated Fare (₹)"
                  type="number"
                  step="1"
                  min="1"
                  value={estimatedFare}
                  onChange={(e) => setEstimatedFare(e.target.value)}
                  required
                />
                <InputField
                  label="Driver Quote (₹)"
                  type="number"
                  step="1"
                  min="1"
                  placeholder="e.g. 260"
                  value={driverQuotedFare}
                  onChange={(e) => setDriverQuotedFare(e.target.value)}
                  required
                />
              </div>
              <SecondaryButton
                type="button"
                fullWidth
                disabled={estimatingFare}
                leftIcon={<Calculator className="h-4 w-4" />}
                onClick={() => void handleEstimateFare()}
              >
                {estimatingFare ? "Calculating..." : "Auto-Fill Estimated Tariff Fare"}
              </SecondaryButton>
            </div>

            {computedDifference !== null && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                  computedDifference > 0
                    ? "border-rose-200 bg-rose-50 text-rose-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                {computedDifference > 0
                  ? `Calculated Overcharge Difference: +₹${computedDifference}`
                  : "Driver quote must be higher than estimated fare to file an overcharge report."}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="report-description"
                className="block text-sm font-medium text-navy-800"
              >
                Incident Description
              </label>
              <textarea
                id="report-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe route, luggage/time context, and meter refusal. Do NOT include vehicle plate numbers, phone numbers, or names."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-navy-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                required
              />
            </div>

            <InputField
              label="Optional Supporting Evidence Note"
              placeholder="e.g. Metro exit gate timestamp or tariff screenshot ref"
              helperText="Avoid personal details, phone numbers, or license plate numbers."
              value={evidenceNote}
              onChange={(e) => setEvidenceNote(e.target.value)}
            />

            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <PrimaryButton type="submit" fullWidth loading={submitting}>
              Submit Overcharge Report
            </PrimaryButton>
          </form>

          {/* Student's Own Submissions Status */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
            <div className="mb-3 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-accent-600" />
              <h2 className="text-sm font-bold text-navy-900">Your Submitted Reports</h2>
            </div>
            {myReports.length === 0 ? (
              <p className="text-xs text-slate-600">
                Reports you file appear here with live moderation status (Unverified, Reviewed, or Rejected).
              </p>
            ) : (
              <ul className="space-y-2.5">
                {myReports.map((item) => {
                  const badge = getStatusBadgeProps(item.moderation_status);
                  return (
                    <li
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-navy-900">{item.area}</span>
                        <StatusBadge label={badge.label} tone={badge.tone} />
                      </div>
                      <p className="mt-1 text-slate-600">
                        {item.location_name} · +₹{item.difference_amount} ({item.incident_date})
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
