import { Check, Map, Play, Share2, ShieldCheck, XCircle } from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";
import type { JourneyRecord, JourneyStatus } from "@/types/api";

const STATUS_TONE: Record<JourneyStatus, BadgeTone> = {
  Planned: "info",
  "In Progress": "warning",
  Completed: "success",
  Cancelled: "error",
};

interface PreviousJourneysPanelProps {
  journeys: JourneyRecord[];
  onViewOnMap: (journey: JourneyRecord) => void;
  onChangeStatus: (journeyId: number, status: JourneyStatus) => Promise<void>;
  onShare: (journeyId: number) => Promise<void>;
  busyId: number | null;
}

export function PreviousJourneysPanel({
  journeys,
  onViewOnMap,
  onChangeStatus,
  onShare,
  busyId,
}: PreviousJourneysPanelProps) {
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
      <div>
        <h2 className="text-base font-semibold text-navy-900">
          Saved &amp; Previous Journeys
        </h2>
        <p className="text-xs text-slate-600">
          Start, complete, cancel, share, or reload any saved arrival route on the map.
        </p>
      </div>

      {journeys.length === 0 ? (
        <EmptyState
          icon={Map}
          title="No ARRIVE journeys saved yet"
          description="Plan a route above and click Start Journey or Save Journey to manage it here."
        />
      ) : (
        <div className="space-y-3">
          {journeys.map((journey) => {
            const isBusy = busyId === journey.id;
            return (
              <div
                key={journey.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 lg:flex-row lg:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-navy-900">
                      {journey.origin_label} &rarr; {journey.destination_label}
                    </p>
                    <StatusBadge
                      label={journey.journey_status}
                      tone={STATUS_TONE[journey.journey_status] || "neutral"}
                    />
                    {journey.is_shared && (
                      <StatusBadge label="Shared" tone="success" withDot />
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    Mode: <span className="font-medium">{journey.selected_mode}</span>
                    {journey.distance_km !== null && ` · ${journey.distance_km} km`}
                    {journey.duration_minutes !== null &&
                      ` · ~${journey.duration_minutes} min`}
                    {" · "}
                    {new Date(journey.created_at).toLocaleString()}
                  </p>
                  {journey.share_token && (
                    <p className="truncate text-[11px] font-medium text-accent-700">
                      Share endpoint: /api/journeys/shared/{journey.share_token}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onViewOnMap(journey)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-navy-800 hover:bg-slate-50"
                  >
                    <Map className="h-3.5 w-3.5 text-brand-600" />
                    Map
                  </button>

                  {journey.journey_status === "Planned" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onChangeStatus(journey.id, "In Progress")}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Start
                    </button>
                  )}

                  {(journey.journey_status === "Planned" ||
                    journey.journey_status === "In Progress") && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onChangeStatus(journey.id, "Completed")}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Complete
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onChangeStatus(journey.id, "Cancelled")}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    </>
                  )}

                    <Link
                      to={`/parent-tracking?journeyId=${journey.id}`}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Parent Buddy
                    </Link>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onShare(journey.id)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-accent-200 bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700 hover:bg-accent-100 disabled:opacity-50"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share
                    </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
