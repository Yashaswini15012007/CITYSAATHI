import { apiClient } from "@/services/apiClient";
import type {
  JourneyCreatePayload,
  JourneyPlanResponse,
  JourneyRecord,
  JourneyShareResponse,
  JourneyStatus,
  LocationPointInput,
  PlaceCandidate,
} from "@/types/api";

export async function searchArrivalPlaces(
  query: string
): Promise<PlaceCandidate[]> {
  const { data } = await apiClient.get<PlaceCandidate[]>("/api/journeys/places", {
    params: { q: query },
  });
  return data;
}

export async function planArrivalJourney(
  origin: LocationPointInput,
  destination: LocationPointInput
): Promise<JourneyPlanResponse> {
  const { data } = await apiClient.post<JourneyPlanResponse>(
    "/api/journeys/plan",
    { origin, destination }
  );
  return data;
}

export async function fetchJourneys(): Promise<JourneyRecord[]> {
  const { data } = await apiClient.get<JourneyRecord[]>("/api/journeys");
  return data;
}

export async function createArrivalJourney(
  payload: JourneyCreatePayload
): Promise<JourneyRecord> {
  const { data } = await apiClient.post<JourneyRecord>("/api/journeys", payload);
  return data;
}

export async function updateArrivalJourneyStatus(
  journeyId: number,
  journeyStatus: JourneyStatus
): Promise<JourneyRecord> {
  const { data } = await apiClient.patch<JourneyRecord>(
    `/api/journeys/${journeyId}/status`,
    { journey_status: journeyStatus }
  );
  return data;
}

export async function shareArrivalJourney(
  journeyId: number
): Promise<JourneyShareResponse> {
  const { data } = await apiClient.post<JourneyShareResponse>(
    `/api/journeys/${journeyId}/share`
  );
  return data;
}
