import { apiClient } from "@/services/apiClient";
import type {
  FareCalculatePayload,
  FareCalculationResponse,
  FareRule,
} from "@/types/api";

export async function fetchFareRules(): Promise<FareRule[]> {
  const { data } = await apiClient.get<FareRule[]>("/api/fare/rules");
  return data;
}

export async function fetchStateFareRule(state: string): Promise<FareRule> {
  const { data } = await apiClient.get<FareRule>(
    `/api/fare/rules/${encodeURIComponent(state)}`
  );
  return data;
}

export async function calculateAutoFare(
  payload: FareCalculatePayload
): Promise<FareCalculationResponse> {
  const { data } = await apiClient.post<FareCalculationResponse>(
    "/api/fare/calculate",
    payload
  );
  return data;
}
