import { Bike, Bus, Car, Footprints, ListChecks, MapPin, TrainFront, TramFront } from "lucide-react";
import { StatusBadge, type BadgeTone } from "@/components/StatusBadge";
import {
  getTransportAlternativeKey,
  type ArrivalMode,
  type TransportAlternative,
} from "@/types/api";

const MODE_ICON: Record<ArrivalMode, typeof Car> = {
  auto: Car,
  bus: Bus,
  metro: TramFront,
  train: TrainFront,
  walking: Footprints,
  cycling: Bike,
};

const INFO_TONE: Record<TransportAlternative["information_type"], BadgeTone> = {
  estimated: "warning",
  partial_confirmed: "info",
  station_verified: "success",
};

interface TransportAlternativesListProps {
  alternatives: TransportAlternative[];
  selectedOptionKey: string;
  onSelectAlternative: (alt: TransportAlternative) => void;
}

export function TransportAlternativesList({
  alternatives,
  selectedOptionKey,
  onSelectAlternative,
}: TransportAlternativesListProps) {
  if (alternatives.length === 0) return null;

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-navy-900">
            Route Options &amp; Chennai Transit Modes
          </h2>
          <p className="text-xs text-slate-600">
            Select an option to display its own route geometry, stops, and directions on the map.
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        {alternatives.map((alt) => {
          const Icon = MODE_ICON[alt.mode] || Car;
          const optionKey = getTransportAlternativeKey(alt);
          const isSelected = selectedOptionKey === optionKey;
          const stops = alt.intermediate_stops || [];
          const steps = alt.steps || [];

          return (
            <button
              key={optionKey}
              type="button"
              onClick={() => onSelectAlternative(alt)}
              className={`w-full rounded-xl border p-4 text-left transition-all ${
                isSelected
                  ? "border-accent-600 bg-accent-50/40 ring-1 ring-accent-600"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60"
              }`}
            >
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      isSelected
                        ? "bg-accent-600 text-white"
                        : "bg-slate-100 text-navy-700"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-navy-900">
                      {alt.label}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      {alt.distance_km !== null && (
                        <span>Distance: {alt.distance_km} km</span>
                      )}
                      {alt.duration_minutes !== null ? (
                        <span>Est. Duration: {alt.duration_minutes} min</span>
                      ) : (
                        <span>Timing unavailable</span>
                      )}
                    </div>
                  </div>
                </div>

                <StatusBadge
                  label={alt.badge_label}
                  tone={INFO_TONE[alt.information_type]}
                />
              </div>

              {alt.confirmed_details && (
                <p className="mt-2.5 rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-navy-800">
                  {alt.confirmed_details}
                </p>
              )}
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {alt.notes}
              </p>

              {isSelected && stops.length > 0 && (
                <div className="mt-3 space-y-1.5 rounded-lg border border-slate-200 bg-white p-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-accent-700">
                    <MapPin className="h-3.5 w-3.5" />
                    Stops / Stations ({stops.length})
                  </p>
                  <p className="text-xs leading-relaxed text-navy-800">
                    {stops.map((st) => st.label).join(" → ")}
                  </p>
                </div>
              )}

              {isSelected && steps.length > 0 && (
                <div className="mt-3 space-y-1.5 rounded-lg border border-slate-200 bg-white p-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-navy-800">
                    <ListChecks className="h-3.5 w-3.5 text-accent-600" />
                    Step-by-step Directions ({steps.length})
                  </p>
                  <ol className="max-h-40 space-y-1 overflow-y-auto pr-1 text-xs text-slate-700">
                    {steps.map((step, idx) => (
                      <li key={`${optionKey}-step-${idx}`} className="flex justify-between gap-2">
                        <span>
                          {idx + 1}. {step.instruction}
                        </span>
                        {step.distance_km > 0 && (
                          <span className="shrink-0 text-[11px] text-slate-500">
                            {step.distance_km} km
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
