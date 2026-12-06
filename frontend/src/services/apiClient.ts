import axios, { AxiosError, AxiosInstance } from "axios";
import { env } from "@/utils/env";
import type { ApiError } from "@/types/api";

interface FastApiValidationItem {
  loc?: Array<string | number>;
  msg?: string;
}

interface FastApiErrorBody {
  detail?: string | FastApiValidationItem[];
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: env.apiBaseUrl,
  timeout: 10000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<FastApiErrorBody>) => {
    const detail = error.response?.data?.detail;
    const fieldErrors: Record<string, string> = {};
    let message = error.message || "An unexpected network error occurred.";

    if (typeof detail === "string") {
      message = detail;
    } else if (Array.isArray(detail) && detail.length > 0) {
      const messages: string[] = [];
      for (const item of detail) {
        const msg = item.msg?.replace(/^Value error,\s*/i, "") || "Invalid input";
        messages.push(msg);
        const field = item.loc?.[item.loc.length - 1];
        if (typeof field === "string" && field !== "__root__") {
          fieldErrors[field] = msg;
        }
      }
      message = messages[0] || "Please verify the highlighted fields.";
    }

    if (error.response?.status === 401) {
      const reqUrl = error.config?.url || "";
      const isAuthProbe =
        reqUrl.includes("/api/auth/me") ||
        reqUrl.includes("/api/auth/login") ||
        reqUrl.includes("/api/auth/register");
      if (!isAuthProbe && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("citysaathi:unauthorized"));
      }
    }

    const normalizedError: ApiError = {
      message,
      statusCode: error.response?.status,
      fieldErrors: Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined,
    };
    return Promise.reject(normalizedError);
  }
);
