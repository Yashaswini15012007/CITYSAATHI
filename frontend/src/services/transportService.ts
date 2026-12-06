import { apiClient } from "@/services/apiClient";
import type {
  BusStop,
  GtfsRouteSearchItem,
  GtfsStopItem,
  LiveBusOverviewResponse,
  LiveRouteDetailResponse,
  SavedBusRoute,
  TransportRouteDetailResponse,
  TransportSearchResponse,
} from "@/types/api";

export async function searchBusStops(query: string): Promise<BusStop[]> {
  const { data } = await apiClient.get<BusStop[]>("/api/transport/stops", {
    params: { q: query },
  });
  return data;
}

export async function searchBusRoutes(params: {
  origin: string;
  destination: string;
  serviceType?: string;
}): Promise<TransportSearchResponse> {
  const { data } = await apiClient.get<TransportSearchResponse>(
    "/api/transport/routes/search",
    {
      params: {
        origin: params.origin,
        destination: params.destination,
        service_type:
          params.serviceType && params.serviceType !== "All"
            ? params.serviceType
            : undefined,
      },
    }
  );
  return data;
}

export async function fetchBusRouteDetails(
  routeId: number
): Promise<TransportRouteDetailResponse> {
  const { data } = await apiClient.get<TransportRouteDetailResponse>(
    `/api/transport/routes/${routeId}`
  );
  return data;
}

export async function fetchSavedBusRoutes(): Promise<SavedBusRoute[]> {
  const { data } = await apiClient.get<SavedBusRoute[]>(
    "/api/transport/saved-routes"
  );
  return data;
}

export async function saveBusRoute(payload: {
  route_id: number;
  boarding_stop_name?: string;
  destination_stop_name?: string;
}): Promise<SavedBusRoute> {
  const { data } = await apiClient.post<SavedBusRoute>(
    "/api/transport/saved-routes",
    payload
  );
  return data;
}

export async function removeSavedBusRoute(routeId: number): Promise<void> {
  await apiClient.delete(`/api/transport/saved-routes/${routeId}`);
}

export async function fetchLiveBusOverview(params?: {
  route_number?: string;
  lat?: number;
  lng?: number;
  radius_km?: number;
  include_unmatched?: boolean;
  limit?: number;
  force_refresh?: boolean;
}): Promise<LiveBusOverviewResponse> {
  const { data } = await apiClient.get<LiveBusOverviewResponse>(
    "/api/transport/live/overview",
    { params }
  );
  return data;
}

export async function fetchLiveBusRouteDetail(
  routeCode: string,
  directionId?: number
): Promise<LiveRouteDetailResponse> {
  const { data } = await apiClient.get<LiveRouteDetailResponse>(
    `/api/transport/live/routes/${encodeURIComponent(routeCode)}`,
    { params: directionId !== undefined ? { direction_id: directionId } : undefined }
  );
  return data;
}

export async function searchGtfsBusStops(query: string): Promise<GtfsStopItem[]> {
  const { data } = await apiClient.get<GtfsStopItem[]>("/api/transport/gtfs/stops", {
    params: { q: query },
  });
  return data;
}

export async function searchGtfsBusRoutes(params: {
  origin: string;
  destination: string;
}): Promise<GtfsRouteSearchItem[]> {
  const { data } = await apiClient.get<GtfsRouteSearchItem[]>(
    "/api/transport/gtfs/routes/search",
    { params }
  );
  return data;
}
