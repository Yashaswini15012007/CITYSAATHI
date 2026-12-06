import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ToastNotifications } from "@/components/ToastNotifications";
import { AppProvider } from "@/contexts/AppContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { ToastProvider } from "@/contexts/ToastContext";
import { AppLayout } from "@/layouts/AppLayout";
import { ArrivePage } from "@/pages/ArrivePage";
import { DashboardPage } from "@/pages/DashboardPage";
import { FareCheckerPage } from "@/pages/FareCheckerPage";
import { HeatmapPage } from "@/pages/HeatmapPage";
import { LoginPage } from "@/pages/LoginPage";
import { ParentTrackingPage } from "@/pages/ParentTrackingPage";
import { ProfilePage } from "@/pages/ProfilePage";
import { PublicParentTrackPage } from "@/pages/PublicParentTrackPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { RidePage } from "@/pages/RidePage";
import { SavedPlacesPage } from "@/pages/SavedPlacesPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { SplashPage } from "@/pages/SplashPage";
import { TalkPage } from "@/pages/TalkPage";
import { TripHistoryPage } from "@/pages/TripHistoryPage";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<SplashPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/track/:shareToken" element={<PublicParentTrackPage />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <AppLayout>
              <DashboardPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/arrive"
        element={
          <ProtectedRoute>
            <AppLayout>
              <ArrivePage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/ride"
        element={
          <ProtectedRoute>
            <AppLayout>
              <RidePage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/fare-checker"
        element={
          <ProtectedRoute>
            <AppLayout>
              <FareCheckerPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/talk"
        element={
          <ProtectedRoute>
            <AppLayout>
              <TalkPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/parent-tracking"
        element={
          <ProtectedRoute>
            <AppLayout>
              <ParentTrackingPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/heatmap"
        element={
          <ProtectedRoute>
            <AppLayout>
              <HeatmapPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/saved-places"
        element={
          <ProtectedRoute>
            <AppLayout>
              <SavedPlacesPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/trip-history"
        element={
          <ProtectedRoute>
            <AppLayout>
              <TripHistoryPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <AppLayout>
              <ProfilePage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <AppLayout>
              <SettingsPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="*"
        element={
          <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
            <div className="max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-8 shadow-card">
              <p className="text-xs font-semibold uppercase tracking-wide text-accent-700">
                404 · Page Not Found
              </p>
              <h1 className="text-xl font-bold text-navy-900">
                We couldn&apos;t find that CitySaathi page
              </h1>
              <p className="text-sm text-slate-600">
                The route you requested does not exist or may have moved.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Link
                  to="/dashboard"
                  className="inline-flex min-h-[42px] items-center rounded-xl bg-accent-600 px-4 py-2 text-sm font-semibold text-white hover:bg-accent-700"
                >
                  Open Dashboard
                </Link>
                <Link
                  to="/login"
                  className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-navy-800 hover:bg-slate-50"
                >
                  Sign In
                </Link>
              </div>
            </div>
          </div>
        }
      />
    </Routes>
  );
}

export function App() {
  return (
    <AppProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
          <ToastNotifications />
        </ToastProvider>
      </AuthProvider>
    </AppProvider>
  );
}

export default App;
