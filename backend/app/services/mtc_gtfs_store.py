import csv
from dataclasses import dataclass
import io
import logging
from pathlib import Path
import sqlite3
from threading import Lock
import zipfile

import httpx

logger = logging.getLogger("citysaathi.mtc_gtfs")

BACKEND_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_GTFS_DIR = BACKEND_ROOT / "data" / "gtfs"


@dataclass(frozen=True)
class GtfsRouteInfo:
    route_id: str
    route_short_name: str
    route_long_name: str


@dataclass(frozen=True)
class GtfsTripInfo:
    trip_id: str
    route_id: str
    direction_id: int
    shape_id: str | None
    trip_headsign: str | None
    service_tier: str | None


@dataclass(frozen=True)
class GtfsStopInfo:
    stop_id: str
    stop_name: str
    stop_lat: float
    stop_lon: float


@dataclass(frozen=True)
class GtfsStopTimeInfo:
    stop_id: str
    stop_name: str
    stop_lat: float
    stop_lon: float
    stop_sequence: int
    arrival_time: str
    departure_time: str


class MtcGtfsStore:
    """SQLite-indexed static Chennai MTC GTFS store (from Reclaim Chennai mtc.zip)."""

    def __init__(
        self,
        data_dir: Path | None = None,
        gtfs_url: str = "https://maps.reclaim.city/gtfs/mtc.zip",
    ) -> None:
        self.data_dir = (data_dir or DEFAULT_GTFS_DIR).resolve()
        self.zip_path = self.data_dir / "mtc.zip"
        self.db_path = self.data_dir / "mtc_gtfs.sqlite"
        self.gtfs_url = gtfs_url
        self._lock = Lock()
        self._feed_version: str | None = None
        self._route_cache: dict[str, GtfsRouteInfo] = {}
        self._loaded = False

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def is_ready(self) -> bool:
        return self.db_path.is_file() and self.db_path.stat().st_size > 0

    def ensure_initialized(self, *, allow_download: bool = True) -> bool:
        if self._loaded and self.is_ready():
            return True

        with self._lock:
            if self._loaded and self.is_ready():
                return True

            self.data_dir.mkdir(parents=True, exist_ok=True)

            if not self.db_path.is_file():
                if not self.zip_path.is_file():
                    if not allow_download:
                        return False
                    if not self._download_zip():
                        return False
                try:
                    self.build_from_zip(self.zip_path)
                except Exception as exc:
                    logger.warning("Failed to build MTC GTFS SQLite index: %s", exc)
                    return False

            self._warm_route_cache()
            self._loaded = True
            return True

    def _download_zip(self) -> bool:
        try:
            resp = httpx.get(self.gtfs_url, timeout=45.0, follow_redirects=True)
            resp.raise_for_status()
            if not resp.content:
                return False
            tmp_path = self.zip_path.with_suffix(".zip.tmp")
            tmp_path.write_bytes(resp.content)
            tmp_path.replace(self.zip_path)
            return True
        except Exception as exc:
            logger.warning("Unable to download MTC GTFS archive: %s", exc)
            return False

    def build_from_zip(self, zip_file: Path) -> None:
        tmp_db = self.db_path.with_suffix(".sqlite.tmp")
        if tmp_db.exists():
            tmp_db.unlink()

        conn = sqlite3.connect(tmp_db)
        try:
            conn.execute("PRAGMA journal_mode=OFF")
            conn.execute("PRAGMA synchronous=OFF")
            conn.executescript(
                """
                CREATE TABLE gtfs_meta (
                    key TEXT PRIMARY KEY,
                    value TEXT
                );
                CREATE TABLE gtfs_routes (
                    route_id TEXT PRIMARY KEY,
                    route_short_name TEXT NOT NULL,
                    route_long_name TEXT NOT NULL
                );
                CREATE TABLE gtfs_stops (
                    stop_id TEXT PRIMARY KEY,
                    stop_name TEXT NOT NULL,
                    stop_lat REAL NOT NULL,
                    stop_lon REAL NOT NULL
                );
                CREATE TABLE gtfs_trips (
                    trip_id TEXT PRIMARY KEY,
                    route_id TEXT NOT NULL,
                    direction_id INTEGER NOT NULL,
                    shape_id TEXT,
                    trip_headsign TEXT,
                    service_tier TEXT
                );
                CREATE TABLE gtfs_stop_times (
                    trip_id TEXT NOT NULL,
                    arrival_time TEXT NOT NULL,
                    departure_time TEXT NOT NULL,
                    stop_id TEXT NOT NULL,
                    stop_sequence INTEGER NOT NULL
                );
                CREATE TABLE gtfs_shapes (
                    shape_id TEXT NOT NULL,
                    shape_pt_lat REAL NOT NULL,
                    shape_pt_lon REAL NOT NULL,
                    shape_pt_sequence INTEGER NOT NULL
                );
                """
            )

            with zipfile.ZipFile(zip_file, "r") as zf:
                names = set(zf.namelist())

                if "feed_info.txt" in names:
                    with io.TextIOWrapper(zf.open("feed_info.txt"), encoding="utf-8-sig") as f:
                        for row in csv.DictReader(f):
                            for k, v in row.items():
                                if k and v is not None:
                                    conn.execute(
                                        "INSERT OR REPLACE INTO gtfs_meta (key, value) VALUES (?, ?)",
                                        (k, v.strip()),
                                    )
                            break

                if "routes.txt" in names:
                    with io.TextIOWrapper(zf.open("routes.txt"), encoding="utf-8-sig") as f:
                        batch = [
                            (
                                (r.get("route_id") or "").strip(),
                                (r.get("route_short_name") or r.get("route_id") or "").strip(),
                                (r.get("route_long_name") or "").strip(),
                            )
                            for r in csv.DictReader(f)
                            if (r.get("route_id") or "").strip()
                        ]
                        conn.executemany(
                            "INSERT OR REPLACE INTO gtfs_routes (route_id, route_short_name, route_long_name) VALUES (?, ?, ?)",
                            batch,
                        )

                if "stops.txt" in names:
                    with io.TextIOWrapper(zf.open("stops.txt"), encoding="utf-8-sig") as f:
                        batch = []
                        for r in csv.DictReader(f):
                            sid = (r.get("stop_id") or "").strip()
                            if not sid:
                                continue
                            try:
                                lat = float(r["stop_lat"])
                                lon = float(r["stop_lon"])
                            except (KeyError, TypeError, ValueError):
                                continue
                            batch.append((sid, (r.get("stop_name") or sid).strip(), lat, lon))
                        conn.executemany(
                            "INSERT OR REPLACE INTO gtfs_stops (stop_id, stop_name, stop_lat, stop_lon) VALUES (?, ?, ?, ?)",
                            batch,
                        )

                if "trips.txt" in names:
                    with io.TextIOWrapper(zf.open("trips.txt"), encoding="utf-8-sig") as f:
                        batch = []
                        for r in csv.DictReader(f):
                            tid = (r.get("trip_id") or "").strip()
                            rid = (r.get("route_id") or "").strip()
                            if not tid or not rid:
                                continue
                            try:
                                direction = int((r.get("direction_id") or "0").strip() or "0")
                            except ValueError:
                                direction = 0
                            batch.append(
                                (
                                    tid,
                                    rid,
                                    direction,
                                    (r.get("shape_id") or "").strip() or None,
                                    (r.get("trip_headsign") or "").strip() or None,
                                    (r.get("service_tier") or "").strip() or None,
                                )
                            )
                        conn.executemany(
                            "INSERT OR REPLACE INTO gtfs_trips (trip_id, route_id, direction_id, shape_id, trip_headsign, service_tier) VALUES (?, ?, ?, ?, ?, ?)",
                            batch,
                        )

                if "stop_times.txt" in names:
                    with io.TextIOWrapper(zf.open("stop_times.txt"), encoding="utf-8-sig") as f:
                        batch = []
                        for r in csv.DictReader(f):
                            tid = (r.get("trip_id") or "").strip()
                            sid = (r.get("stop_id") or "").strip()
                            if not tid or not sid:
                                continue
                            try:
                                seq = int((r.get("stop_sequence") or "0").strip())
                            except ValueError:
                                continue
                            batch.append(
                                (
                                    tid,
                                    (r.get("arrival_time") or "").strip(),
                                    (r.get("departure_time") or "").strip(),
                                    sid,
                                    seq,
                                )
                            )
                            if len(batch) >= 25000:
                                conn.executemany(
                                    "INSERT INTO gtfs_stop_times (trip_id, arrival_time, departure_time, stop_id, stop_sequence) VALUES (?, ?, ?, ?, ?)",
                                    batch,
                                )
                                batch.clear()
                        if batch:
                            conn.executemany(
                                "INSERT INTO gtfs_stop_times (trip_id, arrival_time, departure_time, stop_id, stop_sequence) VALUES (?, ?, ?, ?, ?)",
                                batch,
                            )

                if "shapes.txt" in names:
                    with io.TextIOWrapper(zf.open("shapes.txt"), encoding="utf-8-sig") as f:
                        batch = []
                        for r in csv.DictReader(f):
                            shid = (r.get("shape_id") or "").strip()
                            if not shid:
                                continue
                            try:
                                lat = float(r["shape_pt_lat"])
                                lon = float(r["shape_pt_lon"])
                                seq = int((r.get("shape_pt_sequence") or "0").strip())
                            except (KeyError, TypeError, ValueError):
                                continue
                            batch.append((shid, lat, lon, seq))
                            if len(batch) >= 25000:
                                conn.executemany(
                                    "INSERT INTO gtfs_shapes (shape_id, shape_pt_lat, shape_pt_lon, shape_pt_sequence) VALUES (?, ?, ?, ?)",
                                    batch,
                                )
                                batch.clear()
                        if batch:
                            conn.executemany(
                                "INSERT INTO gtfs_shapes (shape_id, shape_pt_lat, shape_pt_lon, shape_pt_sequence) VALUES (?, ?, ?, ?)",
                                batch,
                            )

            conn.executescript(
                """
                CREATE INDEX idx_gtfs_stops_name ON gtfs_stops(stop_name);
                CREATE INDEX idx_gtfs_trips_route_dir ON gtfs_trips(route_id, direction_id);
                CREATE INDEX idx_gtfs_stop_times_trip_seq ON gtfs_stop_times(trip_id, stop_sequence);
                CREATE INDEX idx_gtfs_stop_times_stop ON gtfs_stop_times(stop_id);
                CREATE INDEX idx_gtfs_shapes_id_seq ON gtfs_shapes(shape_id, shape_pt_sequence);
                """
            )
            conn.commit()
        finally:
            conn.close()

        tmp_db.replace(self.db_path)

    def _warm_route_cache(self) -> None:
        with self._connect() as conn:
            meta_row = conn.execute(
                "SELECT value FROM gtfs_meta WHERE key = 'feed_version'"
            ).fetchone()
            self._feed_version = meta_row["value"] if meta_row else None
            rows = conn.execute(
                "SELECT route_id, route_short_name, route_long_name FROM gtfs_routes"
            ).fetchall()
            self._route_cache = {
                row["route_id"]: GtfsRouteInfo(
                    route_id=row["route_id"],
                    route_short_name=row["route_short_name"],
                    route_long_name=row["route_long_name"],
                )
                for row in rows
            }

    @property
    def feed_version(self) -> str | None:
        return self._feed_version

    def get_route(self, route_id: str | None) -> GtfsRouteInfo | None:
        if not route_id:
            return None
        if not self._route_cache and self.db_path.is_file():
            self._warm_route_cache()
        direct = self._route_cache.get(route_id)
        if direct:
            return direct
        lowered = route_id.strip().lower()
        for info in self._route_cache.values():
            if info.route_short_name.lower() == lowered:
                return info
        return None

    def get_trips_bulk(self, trip_ids: list[str]) -> dict[str, GtfsTripInfo]:
        if not trip_ids or not self.is_ready():
            return {}
        unique_ids = list({tid for tid in trip_ids if tid})
        out: dict[str, GtfsTripInfo] = {}
        with self._connect() as conn:
            for start in range(0, len(unique_ids), 500):
                chunk = unique_ids[start : start + 500]
                placeholders = ",".join("?" for _ in chunk)
                rows = conn.execute(
                    f"SELECT trip_id, route_id, direction_id, shape_id, trip_headsign, service_tier FROM gtfs_trips WHERE trip_id IN ({placeholders})",
                    chunk,
                ).fetchall()
                for r in rows:
                    out[r["trip_id"]] = GtfsTripInfo(
                        trip_id=r["trip_id"],
                        route_id=r["route_id"],
                        direction_id=r["direction_id"],
                        shape_id=r["shape_id"],
                        trip_headsign=r["trip_headsign"],
                        service_tier=r["service_tier"],
                    )
        return out

    def get_stops_bulk(self, stop_ids: list[str]) -> dict[str, GtfsStopInfo]:
        if not stop_ids or not self.is_ready():
            return {}
        unique_ids = list({sid for sid in stop_ids if sid})
        out: dict[str, GtfsStopInfo] = {}
        with self._connect() as conn:
            for start in range(0, len(unique_ids), 500):
                chunk = unique_ids[start : start + 500]
                placeholders = ",".join("?" for _ in chunk)
                rows = conn.execute(
                    f"SELECT stop_id, stop_name, stop_lat, stop_lon FROM gtfs_stops WHERE stop_id IN ({placeholders})",
                    chunk,
                ).fetchall()
                for r in rows:
                    out[r["stop_id"]] = GtfsStopInfo(
                        stop_id=r["stop_id"],
                        stop_name=r["stop_name"],
                        stop_lat=r["stop_lat"],
                        stop_lon=r["stop_lon"],
                    )
        return out

    def get_trip_stop_times(self, trip_id: str, min_sequence: int = 0, limit: int = 8) -> list[GtfsStopTimeInfo]:
        if not trip_id or not self.is_ready():
            return []
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT st.stop_id, s.stop_name, s.stop_lat, s.stop_lon,
                       st.stop_sequence, st.arrival_time, st.departure_time
                FROM gtfs_stop_times st
                JOIN gtfs_stops s ON s.stop_id = st.stop_id
                WHERE st.trip_id = ? AND st.stop_sequence >= ?
                ORDER BY st.stop_sequence ASC
                LIMIT ?
                """,
                (trip_id, min_sequence, limit),
            ).fetchall()
            return [
                GtfsStopTimeInfo(
                    stop_id=r["stop_id"],
                    stop_name=r["stop_name"],
                    stop_lat=r["stop_lat"],
                    stop_lon=r["stop_lon"],
                    stop_sequence=r["stop_sequence"],
                    arrival_time=r["arrival_time"],
                    departure_time=r["departure_time"],
                )
                for r in rows
            ]

    def get_route_detail_bundle(
        self, route_code: str, direction_id: int | None = None
    ) -> dict | None:
        route = self.get_route(route_code)
        if route is None or not self.is_ready():
            return None
        with self._connect() as conn:
            params: list[object] = [route.route_id]
            dir_clause = ""
            if direction_id is not None:
                dir_clause = "AND direction_id = ?"
                params.append(direction_id)
            rep_trip = conn.execute(
                f"""
                SELECT trip_id, direction_id, shape_id, trip_headsign, service_tier
                FROM gtfs_trips
                WHERE route_id = ? {dir_clause}
                ORDER BY direction_id ASC
                LIMIT 1
                """,
                params,
            ).fetchone()
            if rep_trip is None:
                return None

            stops = self.get_trip_stop_times(rep_trip["trip_id"], min_sequence=0, limit=250)
            polyline: list[list[float]] = []
            if rep_trip["shape_id"]:
                shape_rows = conn.execute(
                    """
                    SELECT shape_pt_lat, shape_pt_lon
                    FROM gtfs_shapes
                    WHERE shape_id = ?
                    ORDER BY shape_pt_sequence ASC
                    """,
                    (rep_trip["shape_id"],),
                ).fetchall()
                polyline = [[r["shape_pt_lat"], r["shape_pt_lon"]] for r in shape_rows]
            if not polyline:
                polyline = [[s.stop_lat, s.stop_lon] for s in stops]

            return {
                "route": route,
                "direction_id": rep_trip["direction_id"],
                "trip_headsign": rep_trip["trip_headsign"],
                "service_tier": rep_trip["service_tier"],
                "stops": stops,
                "polyline": polyline,
            }

    def _expand_stop_queries(self, query: str) -> list[str]:
        base = query.strip()
        lowered = base.lower()
        candidates = [base]
        if "/" in base:
            candidates.append(base.split("/", 1)[0].strip())
        alias_map = {
            "chennai central": ["M.G.R. Central", "Central"],
            "central station": ["M.G.R. Central"],
            "mgr central": ["M.G.R. Central"],
            "anna university": ["Anna University"],
            "koyambedu": ["C.M.B.T.", "Koyambedu"],
            "cmbt": ["C.M.B.T."],
            "chennai egmore": ["Egmore"],
            "chennai airport": ["Airport"],
            "guindy": ["Guindy"],
        }
        for key, terms in alias_map.items():
            if key in lowered or lowered in key:
                candidates.extend(terms)
        seen: set[str] = set()
        unique: list[str] = []
        for term in candidates:
            t = term.strip()
            if len(t) >= 2 and t.lower() not in seen:
                seen.add(t.lower())
                unique.append(t)
        return unique or [base]

    def search_stops(self, query: str, limit: int = 12) -> list[GtfsStopInfo]:
        if not self.is_ready():
            return []
        trimmed = query.strip()
        with self._connect() as conn:
            if not trimmed:
                rows = conn.execute(
                    "SELECT stop_id, stop_name, stop_lat, stop_lon FROM gtfs_stops ORDER BY stop_name LIMIT ?",
                    (limit,),
                ).fetchall()
            else:
                terms = self._expand_stop_queries(trimmed)
                clauses = " OR ".join("stop_name LIKE ? OR stop_id LIKE ?" for _ in terms)
                params: list[object] = []
                for t in terms:
                    params.extend([f"%{t}%", f"%{t}%"])
                params.extend([terms[0], limit])
                rows = conn.execute(
                    f"""
                    SELECT stop_id, stop_name, stop_lat, stop_lon
                    FROM gtfs_stops
                    WHERE {clauses}
                    ORDER BY CASE WHEN LOWER(stop_name) = LOWER(?) THEN 0 ELSE 1 END, stop_name
                    LIMIT ?
                    """,
                    params,
                ).fetchall()
            return [
                GtfsStopInfo(
                    stop_id=r["stop_id"],
                    stop_name=r["stop_name"],
                    stop_lat=r["stop_lat"],
                    stop_lon=r["stop_lon"],
                )
                for r in rows
            ]

    def find_nearby_stops(self, lat: float, lng: float, radius_km: float = 1.2, limit: int = 15) -> list[GtfsStopInfo]:
        if not self.is_ready():
            return []
        dlat = radius_km / 111.0
        dlng = radius_km / 108.0
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT stop_id, stop_name, stop_lat, stop_lon
                FROM gtfs_stops
                WHERE stop_lat BETWEEN ? AND ? AND stop_lon BETWEEN ? AND ?
                ORDER BY ((stop_lat - ?) * (stop_lat - ?) + (stop_lon - ?) * (stop_lon - ?)) ASC
                LIMIT ?
                """,
                (lat - dlat, lat + dlat, lng - dlng, lng + dlng, lat, lat, lng, lng, limit),
            ).fetchall()
            return [
                GtfsStopInfo(
                    stop_id=r["stop_id"],
                    stop_name=r["stop_name"],
                    stop_lat=r["stop_lat"],
                    stop_lon=r["stop_lon"],
                )
                for r in rows
            ]

    def search_routes_between_stops(
        self, origin_query: str, dest_query: str, limit: int = 8
    ) -> list[dict]:
        if not self.is_ready():
            return []
        orig_stops = self.search_stops(origin_query, limit=8)
        dest_stops = self.search_stops(dest_query, limit=8)
        if not orig_stops or not dest_stops:
            return []
        orig_ids = [s.stop_id for s in orig_stops]
        dest_ids = [s.stop_id for s in dest_stops]
        o_ph = ",".join("?" for _ in orig_ids)
        d_ph = ",".join("?" for _ in dest_ids)
        with self._connect() as conn:
            rows = conn.execute(
                f"""
                SELECT DISTINCT t.route_id, t.direction_id, t.trip_headsign,
                       so.stop_name AS origin_stop_name, sd.stop_name AS dest_stop_name,
                       MIN(st_o.stop_sequence) AS board_seq,
                       MIN(st_d.stop_sequence) AS alight_seq,
                       st_o.departure_time AS scheduled_departure,
                       st_d.arrival_time AS scheduled_arrival
                FROM gtfs_stop_times st_o
                JOIN gtfs_stop_times st_d ON st_o.trip_id = st_d.trip_id
                JOIN gtfs_trips t ON t.trip_id = st_o.trip_id
                JOIN gtfs_stops so ON so.stop_id = st_o.stop_id
                JOIN gtfs_stops sd ON sd.stop_id = st_d.stop_id
                WHERE st_o.stop_id IN ({o_ph})
                  AND st_d.stop_id IN ({d_ph})
                  AND st_o.stop_sequence < st_d.stop_sequence
                GROUP BY t.route_id, t.direction_id
                ORDER BY t.route_id ASC
                LIMIT ?
                """,
                [*orig_ids, *dest_ids, limit],
            ).fetchall()
            results = []
            for r in rows:
                route = self.get_route(r["route_id"])
                results.append(
                    {
                        "route_id": r["route_id"],
                        "route_short_name": route.route_short_name if route else r["route_id"],
                        "route_long_name": route.route_long_name if route else "",
                        "direction_id": r["direction_id"],
                        "trip_headsign": r["trip_headsign"],
                        "boarding_stop_name": r["origin_stop_name"],
                        "destination_stop_name": r["dest_stop_name"],
                        "scheduled_departure": r["scheduled_departure"],
                        "scheduled_arrival": r["scheduled_arrival"],
                    }
                )
            return results

    def search_routes_between_coordinates(
        self,
        orig_lat: float,
        orig_lng: float,
        dest_lat: float,
        dest_lng: float,
        radius_km: float = 1.8,
        limit: int = 4,
    ) -> list[dict]:
        """Match actual static GTFS direct bus trips between nearby origin and destination stops."""
        if not self.is_ready():
            return []
        orig_stops = self.find_nearby_stops(orig_lat, orig_lng, radius_km=radius_km, limit=8)
        dest_stops = self.find_nearby_stops(dest_lat, dest_lng, radius_km=radius_km, limit=8)
        if not orig_stops or not dest_stops:
            return []

        orig_ids = [s.stop_id for s in orig_stops]
        dest_ids = [s.stop_id for s in dest_stops]
        o_ph = ",".join("?" for _ in orig_ids)
        d_ph = ",".join("?" for _ in dest_ids)

        with self._connect() as conn:
            rows = conn.execute(
                f"""
                SELECT t.route_id, t.trip_id, t.direction_id, t.trip_headsign, t.shape_id,
                       so.stop_id AS origin_stop_id, so.stop_name AS origin_stop_name,
                       so.stop_lat AS origin_lat, so.stop_lon AS origin_lng,
                       sd.stop_id AS dest_stop_id, sd.stop_name AS dest_stop_name,
                       sd.stop_lat AS dest_lat, sd.stop_lon AS dest_lng,
                       st_o.stop_sequence AS board_seq,
                       st_d.stop_sequence AS alight_seq,
                       st_o.departure_time AS scheduled_departure,
                       st_d.arrival_time AS scheduled_arrival
                FROM gtfs_stop_times st_o
                JOIN gtfs_stop_times st_d ON st_o.trip_id = st_d.trip_id
                JOIN gtfs_trips t ON t.trip_id = st_o.trip_id
                JOIN gtfs_stops so ON so.stop_id = st_o.stop_id
                JOIN gtfs_stops sd ON sd.stop_id = st_d.stop_id
                WHERE st_o.stop_id IN ({o_ph})
                  AND st_d.stop_id IN ({d_ph})
                  AND st_o.stop_sequence < st_d.stop_sequence
                GROUP BY t.route_id
                ORDER BY (st_d.stop_sequence - st_o.stop_sequence) ASC, t.route_id ASC
                LIMIT ?
                """,
                [*orig_ids, *dest_ids, limit],
            ).fetchall()

            results: list[dict] = []
            for r in rows:
                route = self.get_route(r["route_id"])
                seq_rows = conn.execute(
                    """
                    SELECT s.stop_id, s.stop_name, s.stop_lat, s.stop_lon, st.stop_sequence
                    FROM gtfs_stop_times st
                    JOIN gtfs_stops s ON s.stop_id = st.stop_id
                    WHERE st.trip_id = ?
                      AND st.stop_sequence BETWEEN ? AND ?
                    ORDER BY st.stop_sequence ASC
                    """,
                    (r["trip_id"], r["board_seq"], r["alight_seq"]),
                ).fetchall()
                stops_along = [
                    {
                        "label": sr["stop_name"],
                        "lat": float(sr["stop_lat"]),
                        "lng": float(sr["stop_lon"]),
                        "kind": "bus_stop",
                    }
                    for sr in seq_rows
                ]
                shape_pts: list[list[float]] = []
                if r["shape_id"]:
                    raw_shape = conn.execute(
                        "SELECT lat, lon FROM gtfs_shapes WHERE shape_id = ? ORDER BY pt_sequence ASC",
                        (r["shape_id"],),
                    ).fetchall()
                    shape_pts = _slice_shape_between_points(
                        [[float(p["lat"]), float(p["lon"])] for p in raw_shape],
                        float(r["origin_lat"]),
                        float(r["origin_lng"]),
                        float(r["dest_lat"]),
                        float(r["dest_lng"]),
                    )
                if len(shape_pts) < 2 and len(stops_along) >= 2:
                    shape_pts = [[s["lat"], s["lng"]] for s in stops_along]

                results.append(
                    {
                        "route_id": r["route_id"],
                        "route_short_name": route.route_short_name if route else r["route_id"],
                        "route_long_name": route.route_long_name if route else "",
                        "boarding_stop_name": r["origin_stop_name"],
                        "destination_stop_name": r["dest_stop_name"],
                        "scheduled_departure": r["scheduled_departure"],
                        "scheduled_arrival": r["scheduled_arrival"],
                        "stops": stops_along,
                        "polyline": shape_pts,
                    }
                )
            return results


def _slice_shape_between_points(
    shape: list[list[float]],
    o_lat: float,
    o_lng: float,
    d_lat: float,
    d_lng: float,
) -> list[list[float]]:
    if len(shape) < 2:
        return shape

    def nearest_idx(lat: float, lng: float) -> int:
        best_i = 0
        best_d = float("inf")
        for idx, pt in enumerate(shape):
            d = (pt[0] - lat) ** 2 + (pt[1] - lng) ** 2
            if d < best_d:
                best_d = d
                best_i = idx
        return best_i

    i_start = nearest_idx(o_lat, o_lng)
    i_end = nearest_idx(d_lat, d_lng)
    if i_start < i_end:
        return shape[i_start : i_end + 1]
    if i_start > i_end:
        return list(reversed(shape[i_end : i_start + 1]))
    return shape
