import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { AuthContext } from "@/contexts/contextInstances";
import {
  fetchCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
} from "@/services/authService";
import {
  fetchStudentProfile,
  updateStudentProfile,
} from "@/services/studentService";
import type {
  LoginPayload,
  RegisterPayload,
  StudentProfileData,
  StudentProfileUpdatePayload,
  UserData,
} from "@/types/api";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserData | null>(null);
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    fetchCurrentUser()
      .then((session) => {
        if (active) {
          setUser(session.user);
          setProfile(session.profile);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setProfile(null);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null);
      setProfile(null);
    };
    window.addEventListener("citysaathi:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("citysaathi:unauthorized", handleUnauthorized);
  }, []);

  const login = useCallback(async (payload: LoginPayload) => {
    const session = await loginUser(payload);
    setUser(session.user);
    setProfile(session.profile);
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const session = await registerUser(payload);
    setUser(session.user);
    setProfile(session.profile);
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } finally {
      setUser(null);
      setProfile(null);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const data = await fetchStudentProfile();
    setUser(data.user);
    setProfile(data.profile);
  }, []);

  const updateProfile = useCallback(
    async (payload: StudentProfileUpdatePayload) => {
      const data = await updateStudentProfile(payload);
      setUser(data.user);
      setProfile(data.profile);
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAuthenticated: Boolean(user),
        isLoading,
        login,
        register,
        logout,
        refreshProfile,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
