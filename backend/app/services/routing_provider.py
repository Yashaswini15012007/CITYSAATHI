from dataclasses import dataclass, field
import math
import httpx

from app.schemas.journey import PlaceCandidate
from app.services.chennai_transit_catalog import (
    CHENNAI_LANDMARKS,
    METRO_STATIONS,
    SUBURBAN_RAIL_STATIONS,
)
from app.services.mtc_realtime_service import get_mtc_gtfs_store

OSRM_DRIVING_BASE_URL = "https://router.project-osrm.org/route/v1/driving"
OSM_FOOT_BASE_URL = "https://routing.openstreetmap.de/routed-foot/route/v1/driving"
OSM_BIKE_BASE_URL = "https://routing.openstreetmap.de/routed-bike/route/v1/driving"
NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "CitySaathi/0.1.0 (Student Travel Companion)"


class RoutingProviderUnavailableError(Exception):
    """Raised when the external routing provider cannot be reached or times out."""


class NoRouteFoundError(Exception):
    """Raised when the routing provider finds no path between endpoints."""


class PlaceNotFoundError(Exception):
    """Raised when a place name cannot be resolved to valid coordinates."""


class InvalidCoordinateError(Exception):
    """Raised when latitude or longitude values are out of valid bounds."""


@dataclass(frozen=True)
class RouteStepData:
    instruction: str
    road_name: str | None
    distance_km: float
    duration_minutes: float


@dataclass(frozen=True)
class OsrmRouteOption:
    route_index: int
    label: str
    distance_km: float
    duration_minutes: float
    polyline: list[list[float]]
    steps: list[RouteStepData] = field(default_factory=list)


@dataclass(frozen=True)
class OsrmRouteResult:
    distance_km: float
    duration_minutes: float
    polyline: list[list[float]]
    source: str = "OSRM (OpenStreetMap)"
    alternatives: list[OsrmRouteOption] = field(default_factory=list)
    steps: list[RouteStepData] = field(default_factory=list)


def validate_coordinates(lat: float, lng: float, role: str = "location") -> tuple[float, float]:
    """Validate geographic coordinate range and reject invalid null-island coordinates."""
    if not (math.isfinite(lat) and math.isfinite(lng)):
        raise InvalidCoordinateError(f"Invalid non-finite coordinates for {role}.")
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise InvalidCoordinateError(
            f"Coordinates out of geographic range for {role}: ({lat}, {lng})."
        )
    if abs(lat) < 1e-6 and abs(lng) < 1e-6:
        raise InvalidCoordinateError(f"Coordinates (0, 0) are invalid for {role}.")
    return round(lat, 6), round(lng, 6)


def search_known_landmarks(query: str) -> list[PlaceCandidate]:
    q = query.strip().lower()
    all_entries: list[tuple[str, tuple[str, ...], float, float, str, str]] = [
        (lm.name, lm.aliases, lm.lat, lm.lng, "Chennai Transit Catalog", lm.category)
        for lm in CHENNAI_LANDMARKS
    ]
    for ms in METRO_STATIONS:
        all_entries.append((ms.name, (ms.name.lower(),), ms.lat, ms.lng, "CMRL Metro Stations", "Metro station"))
    for rs in SUBURBAN_RAIL_STATIONS:
        all_entries.append((rs.name, (rs.name.lower(),), rs.lat, rs.lng, "Suburban / MRTS Stations", "Railway station"))

    if not q:
        return [
            PlaceCandidate(label=e[0], lat=e[2], lng=e[3], source=e[4], category=e[5])
            for e in all_entries[:8]
        ]

    scored: list[tuple[int, PlaceCandidate]] = []
    seen_names: set[str] = set()
    for name, aliases, lat, lng, src, cat in all_entries:
        name_l = name.lower()
        score = 0
        if q == name_l:
            score = 120
        elif q in aliases:
            score = 110
        elif name_l.startswith(q):
            score = 90
        elif q in name_l or (len(name_l) >= 5 and name_l in q):
            score = 75
        else:
            alias_hits = [
                len(a)
                for a in aliases
                if q in a or (len(a) >= 5 and a in q)
            ]
            if alias_hits:
                score = 55 + max(alias_hits)

        if score > 0 and name_l not in seen_names:
            seen_names.add(name_l)
            scored.append(
                (
                    score,
                    PlaceCandidate(
                        label=name,
                        lat=lat,
                        lng=lng,
                        source=src,
                        category=cat,
                    ),
                )
            )

    scored.sort(key=lambda item: -item[0])
    return [candidate for _, candidate in scored]


def search_places_with_nominatim(query: str, limit: int = 6) -> list[PlaceCandidate]:
    results = search_known_landmarks(query)
    trimmed = query.strip()

    # Also match real MTC GTFS bus stops by name so students can pick exact stops
    if trimmed and len(results) < limit:
        try:
            store = get_mtc_gtfs_store()
            if store.is_ready():
                seen_lower = {r.label.lower() for r in results}
                for stop in store.search_stops(trimmed, limit=4):
                    stop_label = f"{stop.stop_name} (MTC Bus Stop)"
                    if stop_label.lower() not in seen_lower:
                        results.append(
                            PlaceCandidate(
                                label=stop_label,
                                lat=stop.stop_lat,
                                lng=stop.stop_lon,
                                source="Chennai MTC GTFS Stops",
                                category="Bus stop",
                            )
                        )
                        seen_lower.add(stop_label.lower())
        except Exception:  # noqa: BLE001
            pass

    if len(results) >= limit or not trimmed:
        return results[:limit]

    search_text = trimmed
    if "chennai" not in search_text.lower() and "tamil nadu" not in search_text.lower():
        search_text = f"{search_text}, Chennai, Tamil Nadu, India"

    try:
        resp = httpx.get(
            NOMINATIM_SEARCH_URL,
            params={
                "q": search_text,
                "format": "json",
                "limit": limit,
                "countrycodes": "in",
            },
            headers={"User-Agent": USER_AGENT},
            timeout=6.0,
        )
        resp.raise_for_status()
        rows = resp.json()
    except httpx.HTTPError:
        return results[:limit]

    seen_labels = {item.label.lower() for item in results}
    for row in rows:
        label = str(row.get("display_name", "")).strip()
        if not label or label.lower() in seen_labels:
            continue
        try:
            lat = float(row["lat"])
            lng = float(row["lon"])
            validate_coordinates(lat, lng, label)
        except (KeyError, ValueError, TypeError, InvalidCoordinateError):
            continue
        results.append(
            PlaceCandidate(
                label=label,
                lat=lat,
                lng=lng,
                source="OpenStreetMap Nominatim",
                category=row.get("type"),
            )
        )
        seen_labels.add(label.lower())
        if len(results) >= limit:
            break

    return results[:limit]


def resolve_place_coordinates(label: str) -> PlaceCandidate:
    known = search_known_landmarks(label)
    if known:
        return known[0]

    candidates = search_places_with_nominatim(label, limit=1)
    if not candidates:
        raise PlaceNotFoundError(
            f"Could not find coordinates for '{label}' in Chennai."
        )
    return candidates[0]


def _format_osrm_steps(route_obj: dict) -> list[RouteStepData]:
    steps: list[RouteStepData] = []
    for leg in route_obj.get("legs") or []:
        for st in leg.get("steps") or []:
            maneuver = st.get("maneuver") or {}
            m_type = str(maneuver.get("type") or "continue").replace("_", " ")
            modifier = str(maneuver.get("modifier") or "").strip()
            road_name = str(st.get("name") or "").strip() or None
            dist_m = float(st.get("distance") or 0.0)
            dur_s = float(st.get("duration") or 0.0)
            if m_type == "arrive":
                text = "Arrive at destination"
            elif m_type == "depart":
                text = f"Start on {road_name}" if road_name else "Start route"
            else:
                turn_desc = f"{m_type.title()} {modifier}".strip()
                text = f"{turn_desc} onto {road_name}" if road_name else turn_desc
            steps.append(
                RouteStepData(
                    instruction=text,
                    road_name=road_name,
                    distance_km=round(dist_m / 1000.0, 2),
                    duration_minutes=round(dur_s / 60.0, 1),
                )
            )
    return steps[:18]


def _parse_osrm_response(
    base_url: str,
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    *,
    request_alternatives: bool,
    source_name: str,
) -> OsrmRouteResult:
    o_lat, o_lng = validate_coordinates(origin_lat, origin_lng, "origin")
    d_lat, d_lng = validate_coordinates(dest_lat, dest_lng, "destination")

    # OSRM strictly expects {lon},{lat};{lon},{lat}
    url = f"{base_url}/{o_lng},{o_lat};{d_lng},{d_lat}"
    params: dict[str, str] = {
        "overview": "full",
        "geometries": "geojson",
        "steps": "true",
    }
    if request_alternatives:
        params["alternatives"] = "true"

    try:
        resp = httpx.get(
            url,
            params=params,
            headers={"User-Agent": USER_AGENT},
            timeout=9.0,
        )
    except httpx.TimeoutException as exc:
        raise RoutingProviderUnavailableError(
            "Routing provider timed out while calculating the path."
        ) from exc
    except httpx.HTTPError as exc:
        raise RoutingProviderUnavailableError(
            "Routing provider is unreachable (check internet connection)."
        ) from exc

    if resp.status_code >= 500:
        raise RoutingProviderUnavailableError(
            f"Routing provider returned HTTP {resp.status_code}."
        )

    try:
        payload = resp.json()
    except ValueError as exc:
        raise RoutingProviderUnavailableError(
            "Routing provider returned an invalid response."
        ) from exc

    code = payload.get("code")
    raw_routes = payload.get("routes") or []
    if code in {"NoRoute", "NoSegment"} or not raw_routes:
        raise NoRouteFoundError(
            "No route could be found between the selected origin and destination."
        )
    if code != "Ok":
        raise RoutingProviderUnavailableError(
            payload.get("message") or "Routing provider rejected the request."
        )

    parsed_options: list[OsrmRouteOption] = []
    seen_signatures: set[tuple[float, float, int]] = set()
    had_malformed_entry = False

    for idx, rt in enumerate(raw_routes):
        coords = (rt.get("geometry") or {}).get("coordinates") or []
        if not coords:
            continue
        try:
            # GeoJSON coordinates are [lon, lat]; Leaflet expects [lat, lng]
            polyline = [[float(coord[1]), float(coord[0])] for coord in coords]
            distance_km = round(float(rt["distance"]) / 1000.0, 2)
            duration_minutes = round(float(rt["duration"]) / 60.0, 1)
        except (IndexError, KeyError, TypeError, ValueError):
            had_malformed_entry = True
            continue

        sig = (distance_km, duration_minutes, len(polyline))
        if sig in seen_signatures:
            continue
        seen_signatures.add(sig)

        steps = _format_osrm_steps(rt)
        parsed_options.append(
            OsrmRouteOption(
                route_index=idx,
                label="Fastest Route" if len(parsed_options) == 0 else f"Alternative Route {len(parsed_options)}",
                distance_km=distance_km,
                duration_minutes=duration_minutes,
                polyline=polyline,
                steps=steps,
            )
        )

    if not parsed_options:
        if had_malformed_entry:
            raise RoutingProviderUnavailableError(
                "Routing provider returned malformed route geometry or metrics."
            )
        raise NoRouteFoundError("Routing provider returned an empty route geometry.")

    # Identify if an alternate is meaningfully shorter in distance than the primary fastest route
    if len(parsed_options) > 1:
        min_dist = min(opt.distance_km for opt in parsed_options)
        labeled: list[OsrmRouteOption] = []
        for idx, opt in enumerate(parsed_options):
            if idx == 0:
                label = "Fastest Route"
            elif opt.distance_km == min_dist and opt.distance_km < parsed_options[0].distance_km:
                label = "Shortest Road Route"
            else:
                label = f"Alternative Route {idx}"
            labeled.append(
                OsrmRouteOption(
                    route_index=idx,
                    label=label,
                    distance_km=opt.distance_km,
                    duration_minutes=opt.duration_minutes,
                    polyline=opt.polyline,
                    steps=opt.steps,
                )
            )
        parsed_options = labeled

    primary = parsed_options[0]
    return OsrmRouteResult(
        distance_km=primary.distance_km,
        duration_minutes=primary.duration_minutes,
        polyline=primary.polyline,
        source=source_name,
        alternatives=parsed_options,
        steps=primary.steps,
    )


def fetch_osrm_driving_route(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> OsrmRouteResult:
    """Fetch primary and any distinct alternative road routes with instructions."""
    return _parse_osrm_response(
        OSRM_DRIVING_BASE_URL,
        origin_lat,
        origin_lng,
        dest_lat,
        dest_lng,
        request_alternatives=True,
        source_name="OSRM (OpenStreetMap)",
    )


def fetch_osrm_profile_route(
    profile: str,
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
) -> OsrmRouteResult | None:
    """Fetch dedicated pedestrian (foot) or cycling (bike) route from OSM DE OSRM when reachable."""
    base_url = OSM_FOOT_BASE_URL if profile == "foot" else OSM_BIKE_BASE_URL
    source_name = (
        "OSRM Foot (routing.openstreetmap.de)"
        if profile == "foot"
        else "OSRM Bicycle (routing.openstreetmap.de)"
    )
    try:
        return _parse_osrm_response(
            base_url,
            origin_lat,
            origin_lng,
            dest_lat,
            dest_lng,
            request_alternatives=False,
            source_name=source_name,
        )
    except (RoutingProviderUnavailableError, NoRouteFoundError, InvalidCoordinateError):
        return None
