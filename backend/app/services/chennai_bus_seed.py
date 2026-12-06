from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.transport import BusStop, RouteStop, TransportRoute

DEMO_DATA_SOURCE = "Chennai MTC Demonstration Dataset (Static Reference)"
DEMO_LAST_UPDATED = "2026-11-01"

SEED_STOPS: tuple[tuple[str, str, str, float, float, bool], ...] = (
    ("MTC-BROADWAY", "Broadway Bus Terminus", "George Town", 13.0886, 80.2839, True),
    ("MTC-CENTRAL", "Chennai Central", "Park Town", 13.0827, 80.2707, True),
    ("MTC-EGMORE", "Chennai Egmore", "Egmore", 13.0732, 80.2609, True),
    ("MTC-LIC", "LIC / Anna Salai", "Mount Road", 13.0631, 80.2654, False),
    ("MTC-THOUSAND", "Thousand Lights", "Anna Salai", 13.0581, 80.2568, False),
    ("MTC-TEYNAMPET", "Teynampet", "Anna Salai", 13.0449, 80.2496, False),
    ("MTC-NANDANAM", "Nandanam", "Anna Salai", 13.0317, 80.2417, False),
    ("MTC-TNAGAR", "T. Nagar Bus Terminus", "T. Nagar", 13.0418, 80.2341, True),
    ("MTC-SAIDAPET", "Saidapet", "Saidapet", 13.0213, 80.2231, True),
    ("MTC-LITTLEMOUNT", "Little Mount", "Saidapet", 13.0148, 80.2236, False),
    ("MTC-ANNAUNIV", "Anna University / CEG", "Guindy", 13.0108, 80.2354, True),
    ("MTC-GUINDY", "Guindy", "Guindy", 13.0067, 80.2206, True),
    ("MTC-KOTTUR", "Kotturpuram", "Kotturpuram", 13.0159, 80.2435, False),
    ("MTC-IITM", "IIT Madras Main Gate", "Adyar", 12.9915, 80.2336, True),
    ("MTC-ADYAR", "Adyar Depot", "Adyar", 13.0012, 80.2565, True),
    ("MTC-BESANT", "Besant Nagar", "Besant Nagar", 12.9989, 80.2667, False),
    ("MTC-VELACHERY", "Velachery Vijayanagar", "Velachery", 12.9815, 80.2180, True),
    ("MTC-AIRPORT", "Chennai Airport (Meenambakkam)", "Meenambakkam", 12.9941, 80.1709, True),
    ("MTC-CHROMEPET", "Chromepet", "Chromepet", 12.9516, 80.1462, False),
    ("MTC-TAMBARAM", "Tambaram", "Tambaram", 12.9249, 80.1000, True),
    ("MTC-KILAMBAKKAM", "Kilambakkam KCBT", "Kilambakkam", 12.8706, 80.0704, True),
    ("MTC-CMBT", "Koyambedu CMBT", "Koyambedu", 13.0694, 80.2063, True),
    ("MTC-VADAPALANI", "Vadapalani", "Vadapalani", 13.0500, 80.2121, False),
    ("MTC-ASHOK", "Ashok Pillar", "Ashok Nagar", 13.0355, 80.2121, False),
    ("MTC-ANNANAGAR", "Anna Nagar Roundtana", "Anna Nagar", 13.0850, 80.2101, True),
    ("MTC-PERAMBUR", "Perambur", "Perambur", 13.1187, 80.2332, True),
)

# Each route: (bus_number, route_name, service_type, operating_hours, frequency_info, [(stop_code, approx_min), ...])
SEED_ROUTES: tuple[tuple[str, str, str, str, str, list[tuple[str, int]]], ...] = (
    (
        "21G",
        "Broadway – Tambaram (via Guindy & Airport)",
        "Deluxe",
        "05:30 – 22:30 (Sample Schedule)",
        "Every 15–25 min (Demonstration)",
        [
            ("MTC-BROADWAY", 0),
            ("MTC-CENTRAL", 8),
            ("MTC-LIC", 15),
            ("MTC-THOUSAND", 20),
            ("MTC-TEYNAMPET", 26),
            ("MTC-SAIDAPET", 35),
            ("MTC-LITTLEMOUNT", 39),
            ("MTC-GUINDY", 44),
            ("MTC-AIRPORT", 58),
            ("MTC-CHROMEPET", 70),
            ("MTC-TAMBARAM", 82),
        ],
    ),
    (
        "A1",
        "Chennai Central – Adyar / Besant Nagar",
        "Express",
        "05:45 – 22:00 (Sample Schedule)",
        "Every 20–30 min (Demonstration)",
        [
            ("MTC-CENTRAL", 0),
            ("MTC-EGMORE", 10),
            ("MTC-LIC", 18),
            ("MTC-TEYNAMPET", 27),
            ("MTC-SAIDAPET", 35),
            ("MTC-ANNAUNIV", 42),
            ("MTC-KOTTUR", 48),
            ("MTC-ADYAR", 55),
            ("MTC-BESANT", 64),
        ],
    ),
    (
        "23C",
        "Chennai Central – Adyar / Besant Nagar (via T. Nagar)",
        "Deluxe",
        "05:30 – 22:15 (Sample Schedule)",
        "Every 15–20 min (Demonstration)",
        [
            ("MTC-CENTRAL", 0),
            ("MTC-EGMORE", 10),
            ("MTC-TNAGAR", 26),
            ("MTC-SAIDAPET", 36),
            ("MTC-ANNAUNIV", 43),
            ("MTC-ADYAR", 53),
            ("MTC-BESANT", 62),
        ],
    ),
    (
        "5C",
        "Broadway – IIT Madras / Adyar",
        "Ordinary",
        "06:00 – 21:30 (Sample Schedule)",
        "Every 25–35 min (Demonstration)",
        [
            ("MTC-BROADWAY", 0),
            ("MTC-CENTRAL", 8),
            ("MTC-LIC", 16),
            ("MTC-NANDANAM", 28),
            ("MTC-KOTTUR", 37),
            ("MTC-ANNAUNIV", 43),
            ("MTC-IITM", 50),
            ("MTC-ADYAR", 56),
        ],
    ),
    (
        "18A",
        "Broadway – Kilambakkam KCBT (via Tambaram)",
        "Express",
        "05:00 – 23:00 (Sample Schedule)",
        "Every 12–20 min (Demonstration)",
        [
            ("MTC-BROADWAY", 0),
            ("MTC-CENTRAL", 8),
            ("MTC-LIC", 15),
            ("MTC-TEYNAMPET", 25),
            ("MTC-SAIDAPET", 33),
            ("MTC-GUINDY", 40),
            ("MTC-CHROMEPET", 62),
            ("MTC-TAMBARAM", 74),
            ("MTC-KILAMBAKKAM", 92),
        ],
    ),
    (
        "M70",
        "Koyambedu CMBT – Velachery (via Guindy)",
        "Deluxe",
        "05:30 – 22:30 (Sample Schedule)",
        "Every 15–20 min (Demonstration)",
        [
            ("MTC-CMBT", 0),
            ("MTC-VADAPALANI", 12),
            ("MTC-ASHOK", 20),
            ("MTC-GUINDY", 32),
            ("MTC-VELACHERY", 46),
        ],
    ),
    (
        "29C",
        "Perambur – Besant Nagar (via Egmore & Adyar)",
        "Deluxe",
        "05:45 – 22:00 (Sample Schedule)",
        "Every 20–25 min (Demonstration)",
        [
            ("MTC-PERAMBUR", 0),
            ("MTC-EGMORE", 18),
            ("MTC-TNAGAR", 34),
            ("MTC-SAIDAPET", 44),
            ("MTC-ANNAUNIV", 51),
            ("MTC-ADYAR", 60),
            ("MTC-BESANT", 68),
        ],
    ),
    (
        "47A",
        "Anna Nagar – Besant Nagar (via CMBT & Anna Univ)",
        "Ordinary",
        "06:00 – 21:45 (Sample Schedule)",
        "Every 20–30 min (Demonstration)",
        [
            ("MTC-ANNANAGAR", 0),
            ("MTC-CMBT", 14),
            ("MTC-VADAPALANI", 24),
            ("MTC-TNAGAR", 36),
            ("MTC-SAIDAPET", 45),
            ("MTC-ANNAUNIV", 52),
            ("MTC-ADYAR", 60),
            ("MTC-BESANT", 68),
        ],
    ),
    (
        "PP21",
        "Chennai Central – Chennai Airport Express",
        "AC",
        "06:00 – 22:00 (Sample Schedule)",
        "Every 30–40 min (Demonstration)",
        [
            ("MTC-CENTRAL", 0),
            ("MTC-EGMORE", 10),
            ("MTC-GUINDY", 34),
            ("MTC-AIRPORT", 48),
        ],
    ),
    (
        "570",
        "Koyambedu CMBT – Velachery / IIT Madras Link",
        "AC",
        "06:00 – 22:30 (Sample Schedule)",
        "Every 20–30 min (Demonstration)",
        [
            ("MTC-CMBT", 0),
            ("MTC-VADAPALANI", 12),
            ("MTC-GUINDY", 30),
            ("MTC-ANNAUNIV", 37),
            ("MTC-IITM", 44),
            ("MTC-VELACHERY", 54),
        ],
    ),
)


def seed_chennai_bus_data(db: Session) -> None:
    """Idempotently populate Chennai MTC demonstration stops and routes."""
    existing = db.scalar(select(BusStop.id).limit(1))
    if existing is not None:
        return

    stop_map: dict[str, BusStop] = {}
    for code, name, area, lat, lng, is_hub in SEED_STOPS:
        stop = BusStop(
            code=code,
            name=name,
            area=area,
            latitude=lat,
            longitude=lng,
            is_major_hub=is_hub,
        )
        db.add(stop)
        stop_map[code] = stop

    db.flush()

    for bus_num, route_name, svc_type, hours, freq, stops in SEED_ROUTES:
        route = TransportRoute(
            bus_number=bus_num,
            route_name=route_name,
            service_type=svc_type,
            origin_name=stop_map[stops[0][0]].name,
            destination_name=stop_map[stops[-1][0]].name,
            operating_hours=hours,
            frequency_info=freq,
            data_source=DEMO_DATA_SOURCE,
            is_live_data=False,
            last_updated=DEMO_LAST_UPDATED,
        )
        db.add(route)
        db.flush()

        for seq, (stop_code, approx_min) in enumerate(stops, start=1):
            db.add(
                RouteStop(
                    route_id=route.id,
                    stop_id=stop_map[stop_code].id,
                    stop_sequence=seq,
                    approx_minutes_from_start=approx_min,
                )
            )

    db.commit()
