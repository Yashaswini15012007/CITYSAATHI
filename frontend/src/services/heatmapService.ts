import { apiClient } from "@/services/apiClient";
import type {
  AnonymizedOverchargeReport,
  HeatmapOverviewResponse,
  ModerationStatus,
  OverchargeReportCreatePayload,
} from "@/types/api";

export interface HeatmapFilterParams {
  area?: string;
  start_date?: string;
  end_date?: string;
  status?: ModerationStatus;
}

export async function fetchHeatmapReports(
  filters: HeatmapFilterParams = {}
): Promise<HeatmapOverviewResponse> {
  const params: Record<string, string> = {};
  if (filters.area?.trim()) {
    params.area = filters.area.trim();
  }
  if (filters.start_date) {
    params.start_date = filters.start_date;
  }
  if (filters.end_date) {
    params.end_date = filters.end_date;
  }
  if (filters.status) {
    params.status = filters.status;
  }

  const response = await apiClient.get<HeatmapOverviewResponse>("/api/heatmap/reports", {
    params,
  });
  return response.data;
}

export async function submitOverchargeReport(
  payload: OverchargeReportCreatePayload
): Promise<AnonymizedOverchargeReport> {
  const response = await apiClient.post<AnonymizedOverchargeReport>("/api/heatmap/reports", payload);
  return response.data;
}

export async function fetchMyOverchargeReports(): Promise<AnonymizedOverchargeReport[]> {
  const response = await apiClient.get<AnonymizedOverchargeReport[]>("/api/heatmap/my-reports");
  return response.data;
}
