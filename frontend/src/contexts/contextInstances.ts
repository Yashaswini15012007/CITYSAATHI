import { createContext } from "react";
import type {
  LoginPayload,
  RegisterPayload,
  StudentProfileData,
  StudentProfileUpdatePayload,
  UserData,
} from "@/types/api";

export interface AppContextValue {
  activeCity: string;
  setActiveCity: (city: string) => void;
}

export interface AuthContextValue {
  user: UserData | null;
  profile: StudentProfileData | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (payload: StudentProfileUpdatePayload) => Promise<void>;
}

export type ToastTone = "success" | "info" | "warning" | "error";

export interface ToastItem {
  id: string;
  title: string;
  message?: string;
  tone: ToastTone;
}

export interface ToastContextValue {
  toasts: ToastItem[];
  showToast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;
}

export const AppContext = createContext<AppContextValue | undefined>(undefined);
export const AuthContext = createContext<AuthContextValue | undefined>(undefined);
export const ToastContext = createContext<ToastContextValue | undefined>(undefined);
