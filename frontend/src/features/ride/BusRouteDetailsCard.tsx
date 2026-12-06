import { Clock, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type { TransportRouteDetailResponse } from "@/types/api";

interface BusRouteDetailsCardProps {
  detail: TransportRouteDetailResponse;
  onClose: () => void;
}

export function BusRouteDetailsCard({
  detail,
  onClose,
}: BusRouteDetailsCardProps) {
  return (
    <div className="rounded-2xl border border-brand-200 bg-white p-5 shadow-card">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-brand-600 px-2.5 py-0.5 text-sm font-bold text-white">
              {detail.bus_number}
            </span>
            <StatusBadge label={detail.service_type} tone="info" />
            <StatusBadge
              label={detail.is_live_data ? "Live Feed" : "Demonstration Dataset"}
              tone={detail.is_live_data ? "success" : "warning"}
            />
          </div>
          <h3 className="mt-2 text-base font-semibold text-navy-900">
            {detail.route_name}
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            {detail.origin_name} &rarr; {detail.destination_name}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close route details"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-navy-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3.5 w-3.5 text-accent-600" />
          {detail.operating_hours}
        </span>
        <span>{detail.frequency_info}</span>
      </div>

      <div className="mt-4 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Full Ordered Stops ({detail.stops.length})
        </p>
        <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
          {detail.stops.map((stop) => (
            <div
              key={`${detail.route_id}-${stop.stop_sequence}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-100 text-[10px] font-bold text-accent-700">
                  {stop.stop_sequence}
                </span>
                <div>
                  <span className="font-semibold text-navy-900">{stop.name}</span>
                  <span className="ml-1.5 text-slate-500">({stop.area})</span>
                </div>
              </div>
              {stop.approx_minutes_from_start !== null && (
                <span className="shrink-0 text-[11px] text-slate-500">
                  +{stop.approx_minutes_from_start} min (sample)
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      <p className="mt-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
        Source: {detail.data_source} &middot; Last updated: {detail.last_updated}
      </p>
    </div>
  );
}
