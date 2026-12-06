export interface HealthResponse {
  application_name: string;
  status: string;
  api_version: string;
  database_status?: string;
}

export interface ApiError {
  message: string;
  statusCode?: number;
  fieldErrors?: Record<string, string>;
}

export interface UserData {
  id: number;
  email: string;
  phone_number: string;
  is_active: boolean;
}

export interface StudentProfileData {
  id: number;
  user_id: number;
  full_name: string;
  college: string;
  home_state: string;
  preferred_language: string;
  target_city: string;
}

export interface AuthSessionResponse {
  user: UserData;
  profile: StudentProfileData;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  phone_number: string;
  password: string;
  confirm_password: string;
  college: string;
  home_state: string;
  preferred_language: string;
}

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface ForgotPasswordPayload {
  identifier: string;
}

export interface ResetPasswordPayload {
  token: string;
  new_password: string;
  confirm_password: string;
}

export interface StudentProfileUpdatePayload {
  full_name: string;
  phone_number?: string;
  college: string;
  home_state: string;
  preferred_language: string;
  target_city: string;
}

export interface MessageResponse {
  message: string;
}

export const LOCATION_CATEGORIES = [
  "College",
  "Hostel",
  "Railway station",
  "Mess",
  "Hospital",
  "ATM",
  "Stationery shop",
] as const;

export type LocationCategory = (typeof LOCATION_CATEGORIES)[number];

export const TRANSPORT_MODES = [
  "Metro",
  "MTC Bus",
  "Suburban Rail",
  "Auto",
  "Multimodal",
  "Walk",
] as const;

export type TransportMode = (typeof TRANSPORT_MODES)[number];

export type JourneyStatus = "Planned" | "In Progress" | "Completed" | "Cancelled";

export interface SavedLocation {
  id: number;
  user_id: number;
  name: string;
  category: LocationCategory;
  address: string;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SavedLocationPayload {
  name: string;
  category: LocationCategory;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
}

export interface TripRecord {
  id: number;
  user_id: number;
  journey_date: string;
  starting_point: string;
  destination: string;
  transport_mode: TransportMode;
  journey_status: JourneyStatus;
  notes: string | null;
  created_at: string;
}

export interface TripCreatePayload {
  journey_date?: string;
  starting_point: string;
  destination: string;
  transport_mode: TransportMode;
  journey_status?: JourneyStatus;
  notes?: string | null;
}

export interface FirstWeekTask {
  day_key: string;
  day_label: string;
  task_key: string;
  title: string;
  description: string;
  recommended_route: string;
  recommended_category: string | null;
  completed: boolean;
  completed_at: string | null;
}

export interface FirstWeekSummary {
  total_tasks: number;
  completed_tasks: number;
  completion_percent: number;
  tasks: FirstWeekTask[];
}

export interface ParentSharingSummary {
  is_active: boolean;
  guardian_name: string | null;
  last_checkpoint: string | null;
  share_token?: string | null;
  destination?: string | null;
}

export interface TravelStatisticsSummary {
  total_trips: number;
  completed_trips: number;
  active_journeys: number;
  total_distance_km: number;
  talk_translations_count: number;
  overcharge_reports_count: number;
  community_reports_count: number;
}

export interface DashboardStudentSummary {
  full_name: string;
  email: string;
  phone_number: string;
  college: string;
  home_state: string;
  preferred_language: string;
  target_city: string;
}

export interface DashboardSummary {
  student: DashboardStudentSummary;
  welcome_message: string;
  saved_locations_count: number;
  saved_locations: SavedLocation[];
  recent_journeys: TripRecord[];
  first_week: FirstWeekSummary;
  parent_sharing: ParentSharingSummary;
  travel_stats?: TravelStatisticsSummary;
}

export type ArrivalMode =
  | "auto"
  | "bus"
  | "metro"
  | "train"
  | "walking"
  | "cycling";

export interface PlaceCandidate {
  label: string;
  lat: number;
  lng: number;
  source: string;
  category?: string | null;
}

export interface LocationPointInput {
  label: string;
  lat?: number | null;
  lng?: number | null;
}

export interface ResolvedLocationPoint {
  label: string;
  lat: number;
  lng: number;
  source: string;
}

export interface IntermediateStopPoint {
  label: string;
  lat: number;
  lng: number;
  kind: string;
}

export interface RouteStepInstruction {
  instruction: string;
  road_name?: string | null;
  distance_km: number;
  duration_minutes: number;
}

export interface TransportAlternative {
  option_id?: string | null;
  mode: ArrivalMode;
  label: string;
  information_type: "estimated" | "station_verified" | "partial_confirmed";
  badge_label: string;
  data_freshness?: string | null;
  distance_km: number | null;
  duration_minutes: number | null;
  confirmed_details: string | null;
  notes: string;
  polyline: Array<[number, number]>;
  intermediate_stops?: IntermediateStopPoint[];
  steps?: RouteStepInstruction[];
}

export function getTransportAlternativeKey(alt: TransportAlternative): string {
  return alt.option_id || alt.mode;
}

export interface JourneyPlanResponse {
  origin: ResolvedLocationPoint;
  destination: ResolvedLocationPoint;
  distance_km: number;
  duration_minutes: number;
  route_source: string;
  polyline: Array<[number, number]>;
  alternatives: TransportAlternative[];
}

export interface JourneyRecord {
  id: number;
  user_id: number;
  origin_label: string;
  origin_lat: number;
  origin_lng: number;
  destination_label: string;
  destination_lat: number;
  destination_lng: number;
  selected_mode: string;
  journey_status: JourneyStatus;
  distance_km: number | null;
  duration_minutes: number | null;
  route_source: string | null;
  polyline: Array<[number, number]>;
  is_shared: boolean;
  share_token: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface JourneyCreatePayload {
  origin_label: string;
  origin_lat: number;
  origin_lng: number;
  destination_label: string;
  destination_lat: number;
  destination_lng: number;
  selected_mode: ArrivalMode | string;
  journey_status: "Planned" | "In Progress";
  distance_km?: number | null;
  duration_minutes?: number | null;
  route_source?: string | null;
  polyline?: Array<[number, number]>;
}

export interface JourneyShareResponse {
  journey: JourneyRecord;
  share_path: string;
  message: string;
}

export interface BusStop {
  id: number;
  code: string;
  name: string;
  area: string;
  latitude: number;
  longitude: number;
  is_major_hub: boolean;
}

export interface RouteStopDetail {
  stop_id: number;
  code: string;
  name: string;
  area: string;
  latitude: number;
  longitude: number;
  stop_sequence: number;
  approx_minutes_from_start: number | null;
}

export interface RouteMatchSummary {
  route_id: number;
  bus_number: string;
  route_name: string;
  service_type: string;
  boarding_stop: RouteStopDetail;
  destination_stop: RouteStopDetail;
  intermediate_stops: RouteStopDetail[];
  operating_hours: string;
  frequency_info: string;
  data_source: string;
  is_live_data: boolean;
  last_updated: string;
  polyline: Array<[number, number]>;
}

export interface TransferRouteAlternative {
  transfer_stop: BusStop;
  first_leg: RouteMatchSummary;
  second_leg: RouteMatchSummary;
  summary: string;
}

export interface TransportSearchResponse {
  data_source: string;
  is_live_data: boolean;
  last_updated: string;
  disclaimer: string;
  origin_stop: BusStop;
  destination_stop: BusStop;
  direct_routes: RouteMatchSummary[];
  alternative_routes: TransferRouteAlternative[];
}

export interface TransportRouteDetailResponse {
  route_id: number;
  bus_number: string;
  route_name: string;
  service_type: string;
  origin_name: string;
  destination_name: string;
  operating_hours: string;
  frequency_info: string;
  data_source: string;
  is_live_data: boolean;
  last_updated: string;
  stops: RouteStopDetail[];
  polyline: Array<[number, number]>;
}

export interface SavedBusRoute {
  id: number;
  route_id: number;
  bus_number: string;
  route_name: string;
  service_type: string;
  boarding_stop_name: string | null;
  destination_stop_name: string | null;
  data_source: string;
  is_live_data: boolean;
  last_updated: string;
  created_at: string;
}

export interface FareRule {
  state: string;
  state_slug: string;
  city_scope: string;
  currency: string;
  base_fare: number;
  included_distance_km: number;
  additional_fare_per_km: number;
  night_multiplier: number;
  night_window: {
    start: string;
    end: string;
    timezone: string;
  };
  waiting_charge_per_minute: number | null;
  rounding_policy: {
    mode: string;
    precision: number;
    status: string;
    note: string;
  };
  verification_status: string;
  provisional_fields: string[];
  source_reference: string;
  effective_date: string;
  helpline: string | null;
}

export interface FareCalculatePayload {
  distance_km: number;
  journey_date: string;
  journey_time: string;
  driver_quoted_fare?: number | null;
  state: string;
}

export interface QuoteComparison {
  driver_quoted_fare: number;
  excess_amount: number;
  percentage_difference: number;
  verdict: "fair" | "slightly_above" | "overcharged" | string;
  explanation: string;
  suggested_response: string;
}

export interface FareCalculationResponse {
  state: string;
  distance_km: number;
  included_distance_km: number;
  additional_distance_km: number;
  base_fare: number;
  additional_fare: number;
  regular_fare: number;
  is_night: boolean;
  night_multiplier: number;
  night_adjustment: number;
  raw_total: number;
  estimated_fare: number;
  rounding_policy_mode: string;
  rounding_is_provisional: boolean;
  verification_status: string;
  provisional_fields: string[];
  source_reference: string;
  effective_date: string;
  helpline: string | null;
  breakdown_steps: string[];
  comparison: QuoteComparison | null;
}

export const TALK_LANGUAGES = ["English", "Telugu", "Hindi", "Tamil"] as const;
export type TalkLanguage = (typeof TALK_LANGUAGES)[number];
export type TalkDirection = "student_to_driver" | "driver_to_student";
export type TalkAiHealthStatus =
  | "connected"
  | "temporarily_unavailable"
  | "manual_mode";

export interface TalkLanguageOption {
  language: TalkLanguage;
  speech_locale: string;
  native_label: string;
}

export interface TalkStatusResponse {
  ai_configured: boolean;
  ai_status: TalkAiHealthStatus;
  status_label: string;
  model_verified: boolean;
  provider: string;
  model: string;
  driver_target_language: TalkLanguage;
  supported_languages: TalkLanguageOption[];
  daily_limit: number;
  daily_limit_enabled: boolean;
  used_today: number;
  remaining_today: number | null;
  quota_exhausted: boolean;
  timezone: string;
  usage_date: string;
  error_detail: string | null;
  notice: string;
  tts_available?: boolean;
  tts_provider?: string;
}

export interface TalkMessageRecord {
  id: number;
  direction: TalkDirection;
  source_language: TalkLanguage;
  target_language: TalkLanguage;
  original_text: string;
  translated_text: string;
  phonetic_text: string | null;
  translation_mode: "gemini_live" | "demo_fallback" | "manual_mode" | string;
  detected_fare_amount: number | null;
  created_at: string;
}

export interface TalkTranslatePayload {
  direction: TalkDirection;
  source_language: TalkLanguage;
  target_language: TalkLanguage;
  text: string;
  allow_demo_fallback?: boolean;
  manual_translation?: string | null;
  distance_km?: number | null;
  journey_date?: string | null;
  journey_time?: string | null;
  quoted_fare_override?: number | null;
  state?: string;
}

export interface TalkTranslateResponse {
  message: TalkMessageRecord;
  ai_configured: boolean;
  ai_status: TalkAiHealthStatus;
  status_label: string;
  ai_usage_recorded: boolean;
  used_today: number;
  remaining_today: number | null;
  fallback_notice: string | null;
  preserved_numbers: string[];
  detected_fare_amounts: number[];
  fare_check: FareCalculationResponse | null;
}

export interface ParentShareSession {
  id: number;
  journey_id: number | null;
  student_display_name: string;
  starting_point: string;
  destination: string;
  origin_lat: number | null;
  origin_lng: number | null;
  dest_lat: number | null;
  dest_lng: number | null;
  journey_status: string;
  share_token: string | null;
  share_path: string | null;
  is_active: boolean;
  expires_at: string;
  latest_lat: number | null;
  latest_lng: number | null;
  latest_location_label: string | null;
  last_updated_at: string | null;
  stopped_at: string | null;
  completed_at: string | null;
}

export interface ParentTrackingStatusResponse {
  active_session: ParentShareSession | null;
}

export interface StartParentSharePayload {
  journey_id?: number | null;
  student_display_name: string;
  starting_point: string;
  destination: string;
  origin_lat?: number | null;
  origin_lng?: number | null;
  dest_lat?: number | null;
  dest_lng?: number | null;
  expires_in_minutes: number;
  opt_in_confirmed: boolean;
}

export interface PublicParentTrackingData {
  student_display_name: string;
  starting_point: string;
  destination: string;
  origin_lat: number | null;
  origin_lng: number | null;
  dest_lat: number | null;
  dest_lng: number | null;
  latest_lat: number | null;
  latest_lng: number | null;
  latest_location_label: string | null;
  journey_status: string;
  is_active: boolean;
  last_updated_at: string | null;
  expires_at: string;
}

export type ModerationStatus = "unverified" | "reviewed" | "rejected";

export interface OverchargeReportCreatePayload {
  location_name: string;
  area: string;
  latitude: number;
  longitude: number;
  distance_km: number;
  estimated_fare: number;
  driver_quoted_fare: number;
  description: string;
  evidence_note?: string | null;
  incident_date?: string | null;
}

export interface AnonymizedOverchargeReport {
  id: number;
  location_name: string;
  area: string;
  latitude: number;
  longitude: number;
  distance_km: number;
  estimated_fare: number;
  driver_quoted_fare: number;
  difference_amount: number;
  description: string;
  evidence_note: string | null;
  moderation_status: ModerationStatus;
  is_verified: boolean;
  incident_badge: string;
  incident_date: string;
  created_at: string;
}

export interface HeatmapHotspot {
  area: string;
  latitude: number;
  longitude: number;
  report_count: number;
  unverified_count: number;
  reviewed_count: number;
  avg_estimated_fare: number;
  avg_quoted_fare: number;
  avg_excess_amount: number;
  max_excess_amount: number;
  intensity: number;
  is_confirmed_pattern: boolean;
  status_label: string;
}

export interface HeatmapOverviewResponse {
  total_reports: number;
  unverified_reports: number;
  reviewed_reports: number;
  avg_excess_amount: number;
  available_areas: string[];
  disclaimer: string;
  hotspots: HeatmapHotspot[];
  reports: AnonymizedOverchargeReport[];
}

export type LiveFeedStatus = "LIVE" | "DELAYED" | "UNAVAILABLE";

export interface LiveStopPrediction {
  stop_id: string;
  stop_name: string;
  latitude: number | null;
  longitude: number | null;
  stop_sequence: number;
  predicted_arrival_at: string | null;
  delay_seconds: number | null;
}

export interface ScheduledStopTimeItem {
  stop_id: string;
  stop_name: string;
  stop_sequence: number;
  scheduled_arrival: string;
  scheduled_departure: string;
}

export interface LiveBusVehicle {
  vehicle_id: string;
  vehicle_label: string;
  latitude: number;
  longitude: number;
  bearing: number | null;
  position_timestamp: string | null;
  is_matched_to_trip: boolean;
  trip_id: string | null;
  route_number: string | null;
  route_name: string | null;
  direction_id: number | null;
  direction_label: string | null;
  service_tier: string | null;
  prediction_status:
    | "live_trip_update"
    | "scheduled_static_only"
    | "no_prediction"
    | "unmatched_vehicle";
  next_stops: LiveStopPrediction[];
  scheduled_stops: ScheduledStopTimeItem[];
}

export interface LiveRouteSummary {
  route_number: string;
  route_name: string;
  live_vehicle_count: intOrNum;
  with_trip_update_count: intOrNum;
}

type intOrNum = number;

export interface GtfsStopItem {
  stop_id: string;
  stop_name: string;
  stop_lat: number;
  stop_lon: number;
  stop_sequence?: number | null;
  scheduled_arrival?: string | null;
  scheduled_departure?: string | null;
}

export interface GtfsRouteSearchItem {
  route_id: string;
  route_short_name: string;
  route_long_name: string;
  direction_id: number;
  trip_headsign: string | null;
  boarding_stop_name: string;
  destination_stop_name: string;
  scheduled_departure: string;
  scheduled_arrival: string;
  is_live_data: boolean;
  schedule_label: string;
}

export interface LiveBusOverviewResponse {
  feed_status: LiveFeedStatus;
  status_reason: string;
  attribution: string;
  official_mtc_url: string;
  is_unofficial_third_party: boolean;
  gtfs_feed_version: string | null;
  feed_timestamp: string | null;
  latest_vehicle_timestamp: string | null;
  last_successful_refresh_at: string | null;
  poll_interval_seconds: number;
  total_vehicles_received: number;
  matched_vehicles_count: number;
  unmatched_vehicles_count: number;
  trip_updates_count: number;
  active_routes: LiveRouteSummary[];
  vehicles: LiveBusVehicle[];
  nearby_stops: GtfsStopItem[];
}

export interface LiveRouteDetailResponse {
  route_id: string;
  route_number: string;
  route_name: string;
  direction_id: number | null;
  trip_headsign: string | null;
  service_tier: string | null;
  feed_status: LiveFeedStatus;
  status_reason: string;
  attribution: string;
  official_mtc_url: string;
  gtfs_feed_version: string | null;
  latest_vehicle_timestamp: string | null;
  vehicles: LiveBusVehicle[];
  stops: GtfsStopItem[];
  polyline: Array<[number, number]>;
}
