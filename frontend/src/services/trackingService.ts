import { apiClient } from "@/services/apiClient";
import type {
  ParentShareSession,
  ParentTrackingStatusResponse,
  PublicParentTrackingData,
  StartParentSharePayload,
} from "@/types/api";

export async function fetchTrackingStatus(): Promise<ParentTrackingStatusResponse> {
  const { data } = await apiClient.get<ParentTrackingStatusResponse>(
    "/api/tracking/status"
  );
  return data;
}

export async function startParentSharing(
  payload: StartParentSharePayload
): Promise<ParentShareSession> {
  const { data } = await apiClient.post<ParentShareSession>(
    "/api/tracking/share/start",
    payload
  );
  return data;
}

export async function updateSharedLocation(payload: {
  latitude: number;
  longitude: number;
  location_label?: string;
}): Promise<ParentShareSession> {
  const { data } = await apiClient.post<ParentShareSession>(
    "/api/tracking/share/location",
    payload
  );
  return data;
}

export async function stopParentSharing(): Promise<ParentShareSession> {
  const { data } = await apiClient.post<ParentShareSession>(
    "/api/tracking/share/stop"
  );
  return data;
}

export async function completeSharedJourney(): Promise<ParentShareSession> {
  const { data } = await apiClient.post<ParentShareSession>(
    "/api/tracking/share/complete"
  );
  return data;
}

export async function fetchPublicParentTracking(
  shareToken: string
): Promise<PublicParentTrackingData> {
  const { data } = await apiClient.get<PublicParentTrackingData>(
    `/api/tracking/public/${encodeURIComponent(shareToken)}`
  );
  return data;
}
