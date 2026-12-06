import { apiClient } from "@/services/apiClient";
import type {
  AuthSessionResponse,
  StudentProfileUpdatePayload,
} from "@/types/api";

export async function fetchStudentProfile(): Promise<AuthSessionResponse> {
  const { data } = await apiClient.get<AuthSessionResponse>(
    "/api/students/profile"
  );
  return data;
}

export async function updateStudentProfile(
  payload: StudentProfileUpdatePayload
): Promise<AuthSessionResponse> {
  const { data } = await apiClient.put<AuthSessionResponse>(
    "/api/students/profile",
    payload
  );
  return data;
}
