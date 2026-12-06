from dataclasses import dataclass


@dataclass(frozen=True)
class FirstWeekTaskDefinition:
    day_key: str
    day_label: str
    task_key: str
    title: str
    description: str
    recommended_route: str
    recommended_category: str | None = None


FIRST_WEEK_CATALOG: tuple[FirstWeekTaskDefinition, ...] = (
    FirstWeekTaskDefinition(
        day_key="day_0",
        day_label="Day 0 · Arrival",
        task_key="station_to_hostel",
        title="Railway station to hostel",
        description="Plan your arrival transfer from Chennai Central, Egmore, or CMBT to your hostel.",
        recommended_route="/arrive",
        recommended_category="Railway station",
    ),
    FirstWeekTaskDefinition(
        day_key="day_0",
        day_label="Day 0 · Arrival",
        task_key="initial_arrival_journey",
        title="Log initial arrival journey",
        description="Save your hostel address and record your first arrival trip in Trip History.",
        recommended_route="/saved-places",
        recommended_category="Hostel",
    ),
    FirstWeekTaskDefinition(
        day_key="day_1",
        day_label="Day 1 · Campus Commute",
        task_key="hostel_to_college",
        title="Hostel to college route",
        description="Check MTC bus numbers and metro connections between your hostel and campus gate.",
        recommended_route="/ride",
        recommended_category="College",
    ),
    FirstWeekTaskDefinition(
        day_key="day_1",
        day_label="Day 1 · Campus Commute",
        task_key="save_first_commute",
        title="Save first daily commute",
        description="Bookmark both your hostel and college under Saved Places for one-tap planning.",
        recommended_route="/saved-places",
        recommended_category="College",
    ),
    FirstWeekTaskDefinition(
        day_key="day_2_3",
        day_label="Days 2–3 · Essentials",
        task_key="discover_mess",
        title="Discover nearby mess / canteen",
        description="Save a reliable mess or tiffin spot near your hostel or campus.",
        recommended_route="/saved-places",
        recommended_category="Mess",
    ),
    FirstWeekTaskDefinition(
        day_key="day_2_3",
        day_label="Days 2–3 · Essentials",
        task_key="discover_atm",
        title="Discover nearest ATM",
        description="Locate and bookmark a nearby ATM for small cash bus/auto fares.",
        recommended_route="/saved-places",
        recommended_category="ATM",
    ),
    FirstWeekTaskDefinition(
        day_key="day_2_3",
        day_label="Days 2–3 · Essentials",
        task_key="discover_hospital",
        title="Discover nearest hospital / clinic",
        description="Save an accessible clinic or hospital near your hostel for emergencies.",
        recommended_route="/saved-places",
        recommended_category="Hospital",
    ),
    FirstWeekTaskDefinition(
        day_key="day_2_3",
        day_label="Days 2–3 · Essentials",
        task_key="discover_stationery",
        title="Discover stationery shop",
        description="Bookmark a nearby stationery and printout shop for first-week lab records.",
        recommended_route="/saved-places",
        recommended_category="Stationery shop",
    ),
    FirstWeekTaskDefinition(
        day_key="day_4_7",
        day_label="Days 4–7 · Explore Safely",
        task_key="explore_chennai",
        title="Explore Chennai landmarks",
        description="Review safe transit routes to Marina Beach, T. Nagar, or Anna Nagar.",
        recommended_route="/arrive",
    ),
    FirstWeekTaskDefinition(
        day_key="day_4_7",
        day_label="Days 4–7 · Explore Safely",
        task_key="weekend_routes",
        title="Check weekend bus & metro fares",
        description="Compare MTC bus and auto fares using official Chennai fare rules.",
        recommended_route="/fare-checker",
    ),
    FirstWeekTaskDefinition(
        day_key="day_4_7",
        day_label="Days 4–7 · Explore Safely",
        task_key="late_return_safety",
        title="Review late-return safety info",
        description="Set up Parent Arrival Buddy and check the Overcharge Heatmap before evening rides.",
        recommended_route="/parent-tracking",
    ),
)

VALID_TASK_KEYS = {item.task_key: item for item in FIRST_WEEK_CATALOG}
