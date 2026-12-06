import { MapPin, Navigation } from "lucide-react";

const CHENNAI_HUBS = [
  "Chennai Central Railway Station",
  "Chennai Egmore Railway Station",
  "Tambaram Railway Station",
  "Chennai International Airport",
  "Koyambedu CMBT Bus Terminus",
  "Kilambakkam Bus Terminus (KCBT)",
  "Anna University / Guindy Hostel Zone",
  "Saveetha University (Thiruverkadu / Velappanchavadi Campus)",
  "Saveetha Engineering & Medical College (Thandalam)",
  "IIT Madras Main Gate / Adyar",
  "SRM Institute (Kattankulathur)",
  "Guindy",
  "Adyar Bus Depot",
  "Velachery MRTS / Vijayanagar",
];

interface LocationSelectorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  allowCurrentLocation?: boolean;
  onUseCurrentLocation?: () => void;
}

export function LocationSelector({
  label,
  value,
  onChange,
  placeholder = "Select or enter a Chennai location",
  allowCurrentLocation = false,
  onUseCurrentLocation,
}: LocationSelectorProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-sm font-medium text-navy-800">{label}</label>
        {allowCurrentLocation && onUseCurrentLocation && (
          <button
            type="button"
            onClick={onUseCurrentLocation}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent-700 hover:text-accent-600"
          >
            <Navigation className="h-3.5 w-3.5" />
            Use GPS
          </button>
        )}
      </div>
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-accent-600" />
        <input
          type="text"
          list="chennai-hub-options"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm text-navy-900 placeholder:text-slate-400 transition-colors focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
        />
        <datalist id="chennai-hub-options">
          {CHENNAI_HUBS.map((hub) => (
            <option key={hub} value={hub} />
          ))}
        </datalist>
      </div>
    </div>
  );
}
