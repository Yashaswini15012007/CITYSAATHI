import { apiClient } from "@/services/apiClient";
import type {
  AuthSessionResponse,
  ForgotPasswordPayload,
  LoginPayload,
  MessageResponse,
  RegisterPayload,
  ResetPasswordPayload,
} from "@/types/api";

export async function registerUser(
  payload: RegisterPayload
): Promise<AuthSessionResponse> {
  const { data } = await apiClient.post<AuthSessionResponse>(
    "/api/auth/register",
    payload
  );
  return { user: data.user, profile: data.profile };
}

export async function loginUser(
  payload: LoginPayload
): Promise<AuthSessionResponse> {
  const { data } = await apiClient.post<AuthSessionResponse>(
    "/api/auth/login",
    payload
  );
  return { user: data.user, profile: data.profile };
}

export async function logoutUser(): Promise<MessageResponse> {
  const { data } = await apiClient.post<MessageResponse>("/api/auth/logout");
  return data;
}

export async function fetchCurrentUser(): Promise<AuthSessionResponse> {
  const { data } = await apiClient.get<AuthSessionResponse>("/api/auth/me");
  return data;
}

export async function requestPasswordReset(
  payload: ForgotPasswordPayload
): Promise<MessageResponse> {
  const { data } = await apiClient.post<MessageResponse>(
    "/api/auth/forgot-password",
    payload
  );
  return data;
}

export async function resetPassword(
  payload: ResetPasswordPayload
): Promise<MessageResponse> {
  const { data } = await apiClient.post<MessageResponse>(
    "/api/auth/reset-password",
    payload
  );
  return data;
}
