from dataclasses import dataclass
import math


@dataclass(frozen=True)
class ChennaiLandmark:
    name: str
    aliases: tuple[str, ...]
    lat: float
    lng: float
    category: str


@dataclass(frozen=True)
class TransitStation:
    name: str
    line: str
    lat: float
    lng: float


@dataclass(frozen=True)
class BusCorridor:
    zone_a: str
    zone_a_lat: float
    zone_a_lng: float
    zone_b: str
    zone_b_lat: float
    zone_b_lng: float
    routes: tuple[str, ...]


CHENNAI_LANDMARKS: tuple[ChennaiLandmark, ...] = (
    ChennaiLandmark(
        name="Chennai Central Railway Station",
        aliases=("chennai central", "mgr central", "central station", "mas"),
        lat=13.0827,
        lng=80.2707,
        category="Railway station",
    ),
    ChennaiLandmark(
        name="Chennai Egmore Railway Station",
        aliases=("egmore", "chennai egmore", "ms"),
        lat=13.0732,
        lng=80.2609,
        category="Railway station",
    ),
    ChennaiLandmark(
        name="Chennai International Airport",
        aliases=("airport", "chennai airport", "meenambakkam", "maa"),
        lat=12.9941,
        lng=80.1709,
        category="Airport",
    ),
    ChennaiLandmark(
        name="Koyambedu CMBT Bus Terminus",
        aliases=("cmbt", "koyambedu", "koyambedu bus stand"),
        lat=13.0694,
        lng=80.2063,
        category="Bus terminus",
    ),
    ChennaiLandmark(
        name="Kilambakkam Bus Terminus (KCBT)",
        aliases=("kilambakkam", "kcbt"),
        lat=12.8706,
        lng=80.0704,
        category="Bus terminus",
    ),
    ChennaiLandmark(
        name="Anna University / Guindy Hostel Zone",
        aliases=("anna university", "ceg", "guindy campus", "guindy hostel"),
        lat=13.0108,
        lng=80.2354,
        category="College",
    ),
    ChennaiLandmark(
        name="IIT Madras Main Gate / Adyar",
        aliases=("iit madras", "iitm", "gajendra circle"),
        lat=12.9915,
        lng=80.2336,
        category="College",
    ),
    ChennaiLandmark(
        name="Adyar Bus Depot",
        aliases=("adyar", "adyar depot"),
        lat=13.0012,
        lng=80.2565,
        category="Transit hub",
    ),
    ChennaiLandmark(
        name="T. Nagar Bus Terminus",
        aliases=("t nagar", "t. nagar", "thyagaraya nagar"),
        lat=13.0418,
        lng=80.2341,
        category="Transit hub",
    ),
    ChennaiLandmark(
        name="Velachery MRTS / Vijayanagar",
        aliases=("velachery", "vijayanagar"),
        lat=12.9815,
        lng=80.2180,
        category="Transit hub",
    ),
    ChennaiLandmark(
        name="Tambaram Railway Station",
        aliases=("tambaram", "tambaram railway station", "tambaram sanatorium"),
        lat=12.9254,
        lng=80.1169,
        category="Railway station",
    ),
    ChennaiLandmark(
        name="Saveetha University (Thiruverkadu / Velappanchavadi Campus)",
        aliases=("saveetha university", "saveetha dental", "saveetha", "velappanchavadi"),
        lat=13.0574,
        lng=80.1232,
        category="College",
    ),
    ChennaiLandmark(
        name="Saveetha Engineering & Medical College (Thandalam)",
        aliases=("saveetha medical", "saveetha engineering", "saveetha thandalam", "kuthambakkam saveetha"),
        lat=13.0256,
        lng=80.0165,
        category="College",
    ),
    ChennaiLandmark(
        name="SRM Institute (Kattankulathur)",
        aliases=("srm", "kattankulathur", "potheri"),
        lat=12.8230,
        lng=80.0444,
        category="College",
    ),
    ChennaiLandmark(
        name="Rajiv Gandhi Government General Hospital (Park Town)",
        aliases=("rajiv gandhi hospital", "government general hospital", "gh chennai", "hospital"),
        lat=13.0806,
        lng=80.2773,
        category="Hospital",
    ),
    ChennaiLandmark(
        name="Fortis Malar Hospital (Adyar)",
        aliases=("fortis malar", "adyar hospital"),
        lat=13.0102,
        lng=80.2587,
        category="Hospital",
    ),
    ChennaiLandmark(
        name="State Bank of India (SBI) Guindy Branch & ATM",
        aliases=("sbi guindy", "guindy atm", "atm"),
        lat=13.0201,
        lng=80.2066,
        category="ATM",
    ),
)

METRO_STATIONS: tuple[TransitStation, ...] = (
    TransitStation("Puratchi Thalaivar Dr. M.G. Ramachandran Central Metro", "Blue / Green Line", 13.0815, 80.2725),
    TransitStation("Egmore Metro", "Green Line", 13.0789, 80.2612),
    TransitStation("Koyambedu Metro", "Green Line", 13.0732, 80.1948),
    TransitStation("CMBT Metro", "Green Line", 13.0686, 80.2087),
    TransitStation("Anna Nagar East Metro", "Green Line", 13.0850, 80.2186),
    TransitStation("Teynampet Metro", "Blue Line", 13.0449, 80.2496),
    TransitStation("Saidapet Metro", "Blue Line", 13.0235, 80.2281),
    TransitStation("Little Mount Metro", "Blue Line", 13.0148, 80.2236),
    TransitStation("Guindy Metro", "Blue Line", 13.0091, 80.2131),
    TransitStation("Alandur Metro", "Blue / Green Line", 13.0041, 80.2015),
    TransitStation("Chennai Airport Metro", "Blue Line", 12.9808, 80.1642),
)

SUBURBAN_RAIL_STATIONS: tuple[TransitStation, ...] = (
    TransitStation("Chennai Park / Central Suburban", "Beach–Tambaram Line", 13.0806, 80.2727),
    TransitStation("Chennai Egmore Suburban", "Beach–Tambaram Line", 13.0732, 80.2609),
    TransitStation("Mambalam Railway Station", "Beach–Tambaram Line", 13.0384, 80.2277),
    TransitStation("Guindy Railway Station", "Beach–Tambaram Line", 13.0086, 80.2133),
    TransitStation("St. Thomas Mount Railway Station", "Beach–Tambaram / MRTS", 12.9955, 80.1986),
    TransitStation("Tambaram Railway Station", "Beach–Tambaram Line", 12.9254, 80.1169),
    TransitStation("Potheri Railway Station", "Tambaram–Chengalpattu Line", 12.8235, 80.0422),
    TransitStation("Velachery MRTS Station", "Chennai Beach–Velachery MRTS", 12.9765, 80.2206),
)

MTC_TRUNK_CORRIDORS: tuple[BusCorridor, ...] = (
    BusCorridor(
        "Chennai Central", 13.0827, 80.2707,
        "Guindy / Anna University / Adyar", 13.0108, 80.2354,
        ("21G", "23C", "A1", "18A"),
    ),
    BusCorridor(
        "Chennai Central", 13.0827, 80.2707,
        "IIT Madras / Adyar", 12.9915, 80.2336,
        ("21G", "23C", "5C"),
    ),
    BusCorridor(
        "Chennai Central", 13.0827, 80.2707,
        "Tambaram", 12.9249, 80.1000,
        ("21G", "18A", "E18"),
    ),
    BusCorridor(
        "Koyambedu CMBT", 13.0694, 80.2063,
        "Guindy / Velachery", 13.0067, 80.2206,
        ("M70", "570", "70V"),
    ),
    BusCorridor(
        "Chennai Egmore", 13.0732, 80.2609,
        "Adyar / Guindy", 13.0067, 80.2400,
        ("23C", "29C", "47A"),
    ),
    BusCorridor(
        "Chennai Airport", 12.9941, 80.1709,
        "Guindy / Anna University", 13.0108, 80.2354,
        ("21G", "PP21", "M70"),
    ),
)


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2) ** 2
    )
    return 2 * radius * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def find_nearest_station(
    lat: float, lng: float, stations: tuple[TransitStation, ...], max_km: float = 3.5
) -> tuple[TransitStation, float] | None:
    best: tuple[TransitStation, float] | None = None
    for st in stations:
        dist = haversine_km(lat, lng, st.lat, st.lng)
        if dist <= max_km and (best is None or dist < best[1]):
            best = (st, round(dist, 2))
    return best


def find_matching_bus_corridor(
    orig_lat: float, orig_lng: float, dest_lat: float, dest_lng: float
) -> BusCorridor | None:
    for corridor in MTC_TRUNK_CORRIDORS:
        forward = (
            haversine_km(orig_lat, orig_lng, corridor.zone_a_lat, corridor.zone_a_lng) <= 3.5
            and haversine_km(dest_lat, dest_lng, corridor.zone_b_lat, corridor.zone_b_lng) <= 3.5
        )
        reverse = (
            haversine_km(orig_lat, orig_lng, corridor.zone_b_lat, corridor.zone_b_lng) <= 3.5
            and haversine_km(dest_lat, dest_lng, corridor.zone_a_lat, corridor.zone_a_lng) <= 3.5
        )
        if forward or reverse:
            return corridor
    return None
