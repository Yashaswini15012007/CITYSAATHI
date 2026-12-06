import { useCallback, useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet.heat";
import { LocateFixed, MapPin } from "lucide-react";
import { env } from "@/utils/env";

export interface MapMarker {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export interface MapEndpoint {
  label: string;
  lat: number;
  lng: number;
}

export interface HeatmapPoint {
  lat: number;
  lng: number;
  intensity: number;
  label: string;
  count: number;
  avgExcess: number;
}

export interface LiveBusMapMarker {
  id: string;
  label: string;
  popupHtml: string;
  lat: number;
  lng: number;
  isMatched: boolean;
}

interface MapContainerProps {
  center?: [number, number];
  zoom?: number;
  markers?: MapMarker[];
  liveBuses?: LiveBusMapMarker[];
  startPoint?: MapEndpoint | null;
  endPoint?: MapEndpoint | null;
  currentLocation?: MapEndpoint | null;
  polyline?: Array<[number, number]>;
  heatmapPoints?: HeatmapPoint[];
  onMapClick?: (lat: number, lng: number) => void;
  pickModeLabel?: string | null;
  title?: string;
  subtitle?: string;
  heightClassName?: string;
}

const CHENNAI_CENTER: [number, number] = [13.0827, 80.2707];

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function MapContainer({
  center = CHENNAI_CENTER,
  zoom = 12,
  markers = [],
  liveBuses = [],
  startPoint = null,
  endPoint = null,
  currentLocation = null,
  polyline = [],
  heatmapPoints = [],
  onMapClick,
  pickModeLabel = null,
  title,
  subtitle,
  heightClassName = "h-64 sm:h-72 lg:h-80",
}: MapContainerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const heatLayerRef = useRef<L.Layer | null>(null);
  const lastBoundsCoordsRef = useRef<Array<[number, number]>>([]);
  const clickHandlerRef = useRef(onMapClick);
  const initialCenterRef = useRef(center);
  const initialZoomRef = useRef(zoom);

  clickHandlerRef.current = onMapClick;

  const fitMapToBounds = useCallback((coords: Array<[number, number]>) => {
    const map = mapRef.current;
    if (!map) return;
    map.invalidateSize();
    if (coords.length >= 2) {
      map.fitBounds(L.latLngBounds(coords), { padding: [36, 36], maxZoom: 16 });
    } else if (coords.length === 1) {
      map.setView(coords[0], 14);
    }
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: initialCenterRef.current,
      zoom: initialZoomRef.current,
      zoomControl: true,
    });

    L.tileLayer(env.mapTileUrl, {
      attribution: env.mapAttribution,
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const handleMapClick = (event: L.LeafletMouseEvent) => {
      clickHandlerRef.current?.(event.latlng.lat, event.latlng.lng);
    };
    map.on("click", handleMapClick);

    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(el);

    return () => {
      map.off("click", handleMapClick);
      observer.disconnect();
      if (heatLayerRef.current) {
        heatLayerRef.current.remove();
        heatLayerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (heatLayerRef.current) {
      heatLayerRef.current.remove();
      heatLayerRef.current = null;
    }
    const boundsCoords: Array<[number, number]> = [];

    if (heatmapPoints.length > 0) {
      if (typeof L.heatLayer === "function") {
        const heatCoords: Array<[number, number, number]> = heatmapPoints.map((pt) => [
          pt.lat,
          pt.lng,
          Math.max(0.25, Math.min(1, pt.intensity)),
        ]);
        heatLayerRef.current = L.heatLayer(heatCoords, {
          radius: 30,
          blur: 22,
          maxZoom: 16,
          max: 1,
          gradient: {
            0.3: "#0d9488",
            0.6: "#f59e0b",
            1.0: "#dc2626",
          },
        }).addTo(map);
      }

      heatmapPoints.forEach((pt) => {
        if (!isValidCoord(pt.lat, pt.lng)) return;
        const isHigh = pt.avgExcess >= 80 || pt.intensity >= 0.7;
        const isModerate = pt.avgExcess >= 35 || pt.intensity >= 0.45;
        const color = isHigh ? "#dc2626" : isModerate ? "#d97706" : "#0d9488";
        L.circleMarker([pt.lat, pt.lng], {
          radius: Math.min(18, 8 + pt.count * 2),
          color,
          fillColor: color,
          fillOpacity: 0.45,
          weight: 2,
        })
          .bindPopup(
            `${pt.label}: ${pt.count} report(s), avg excess Rs.${Math.round(pt.avgExcess)}`
          )
          .addTo(group);
        boundsCoords.push([pt.lat, pt.lng]);
      });
    }

    markers.forEach((marker) => {
      if (!isValidCoord(marker.lat, marker.lng)) return;
      L.circleMarker([marker.lat, marker.lng], {
        radius: 5,
        color: "#0F766E",
        fillColor: "#FFFFFF",
        fillOpacity: 1,
        weight: 2.5,
      })
        .bindPopup(marker.label)
        .addTo(group);
      boundsCoords.push([marker.lat, marker.lng]);
    });

    liveBuses.forEach((bus) => {
      if (!isValidCoord(bus.lat, bus.lng)) return;
      L.circleMarker([bus.lat, bus.lng], {
        radius: bus.isMatched ? 8 : 6,
        color: bus.isMatched ? "#12304A" : "#637381",
        fillColor: bus.isMatched ? "#F4A340" : "#8A9A95",
        fillOpacity: 0.95,
        weight: 2.5,
      })
        .bindPopup(bus.popupHtml)
        .addTo(group);
      boundsCoords.push([bus.lat, bus.lng]);
    });

    const validPolyline = polyline.filter((pt) => isValidCoord(pt[0], pt[1]));
    if (validPolyline.length > 1) {
      L.polyline(validPolyline, {
        color: "#12304A",
        weight: 5,
        opacity: 0.9,
      }).addTo(group);
      validPolyline.forEach((pt) => boundsCoords.push(pt));
    }

    if (currentLocation && isValidCoord(currentLocation.lat, currentLocation.lng)) {
      L.circleMarker([currentLocation.lat, currentLocation.lng], {
        radius: 7,
        color: "#FFFFFF",
        fillColor: "#2563EB",
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup(`Current Location: ${currentLocation.label}`)
        .addTo(group);
      boundsCoords.push([currentLocation.lat, currentLocation.lng]);
    }

    if (startPoint && isValidCoord(startPoint.lat, startPoint.lng)) {
      L.circleMarker([startPoint.lat, startPoint.lng], {
        radius: 9,
        color: "#FFFFFF",
        fillColor: "#21865B",
        fillOpacity: 0.95,
        weight: 3,
      })
        .bindPopup(`Start: ${startPoint.label}`)
        .addTo(group);
      boundsCoords.push([startPoint.lat, startPoint.lng]);
    }

    if (endPoint && isValidCoord(endPoint.lat, endPoint.lng)) {
      L.circleMarker([endPoint.lat, endPoint.lng], {
        radius: 9,
        color: "#12304A",
        fillColor: "#0F766E",
        fillOpacity: 0.95,
        weight: 3,
      })
        .bindPopup(`Destination: ${endPoint.label}`)
        .addTo(group);
      boundsCoords.push([endPoint.lat, endPoint.lng]);
    }

    lastBoundsCoordsRef.current = boundsCoords;
    fitMapToBounds(boundsCoords);
  }, [
    markers,
    liveBuses,
    startPoint,
    endPoint,
    currentLocation,
    polyline,
    heatmapPoints,
    fitMapToBounds,
  ]);

  const hasRouteFeatures = Boolean(
    startPoint || endPoint || polyline.length > 1 || markers.length > 0
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
      {(title || subtitle || pickModeLabel) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-700">
              <MapPin className="h-4 w-4" />
            </div>
            <div>
              {title && (
                <h3 className="text-sm font-semibold text-navy-900">{title}</h3>
              )}
              {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasRouteFeatures && (
              <button
                type="button"
                onClick={() => fitMapToBounds(lastBoundsCoordsRef.current)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-800 hover:bg-slate-50"
              >
                <LocateFixed className="h-3.5 w-3.5 text-accent-600" />
                Zoom to Route
              </button>
            )}
            {pickModeLabel ? (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                {pickModeLabel}
              </span>
            ) : (
              <span className="hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 sm:inline-block">
                OpenStreetMap
              </span>
            )}
          </div>
        </div>
      )}
      <div
        ref={containerRef}
        className={`w-full ${heightClassName} ${onMapClick && pickModeLabel ? "cursor-crosshair" : ""}`}
      />
    </div>
  );
}
