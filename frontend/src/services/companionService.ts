import { apiClient } from "@/services/apiClient";
import type {
  DashboardSummary,
  FirstWeekSummary,
  JourneyStatus,
  SavedLocation,
  SavedLocationPayload,
  TripCreatePayload,
  TripRecord,
} from "@/types/api";

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  const { data } = await apiClient.get<DashboardSummary>("/api/dashboard");
  return data;
}

export async function fetchSavedLocations(params?: {
  category?: string;
  search?: string;
}): Promise<SavedLocation[]> {
  const { data } = await apiClient.get<SavedLocation[]>("/api/locations", {
    params,
  });
  return data;
}

export async function createSavedLocation(
  payload: SavedLocationPayload
): Promise<SavedLocation> {
  const { data } = await apiClient.post<SavedLocation>("/api/locations", payload);
  return data;
}

export async function updateSavedLocation(
  id: number,
  payload: SavedLocationPayload
): Promise<SavedLocation> {
  const { data } = await apiClient.put<SavedLocation>(
    `/api/locations/${id}`,
    payload
  );
  return data;
}

export async function deleteSavedLocation(id: number): Promise<void> {
  await apiClient.delete(`/api/locations/${id}`);
}

export async function fetchTrips(params?: {
  status?: string;
  search?: string;
}): Promise<TripRecord[]> {
  const { data } = await apiClient.get<TripRecord[]>("/api/trips", { params });
  return data;
}

export async function createTrip(
  payload: TripCreatePayload
): Promise<TripRecord> {
  const { data } = await apiClient.post<TripRecord>("/api/trips", payload);
  return data;
}

export async function updateTripStatus(
  id: number,
  journey_status: JourneyStatus
): Promise<TripRecord> {
  const { data } = await apiClient.patch<TripRecord>(`/api/trips/${id}`, {
    journey_status,
  });
  return data;
}

export async function fetchFirstWeekProgress(): Promise<FirstWeekSummary> {
  const { data } = await apiClient.get<FirstWeekSummary>("/api/first-week");
  return data;
}

export async function toggleFirstWeekTask(
  taskKey: string,
  completed: boolean
): Promise<FirstWeekSummary> {
  const { data } = await apiClient.put<FirstWeekSummary>(
    `/api/first-week/${taskKey}`,
    { completed }
  );
  return data;
}
