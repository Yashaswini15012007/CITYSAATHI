import { useState } from "react";
import { LogOut, MapPin, Menu, User, X } from "lucide-react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { StatusBadge } from "@/components/StatusBadge";
import { useAppContext } from "@/hooks/useAppContext";
import { useAuth } from "@/hooks/useAuth";
import { useHealthCheck } from "@/hooks/useHealthCheck";
import { useToast } from "@/hooks/useToast";
import { APP_NAV_ITEMS } from "@/utils/navigation";

export function AppHeader() {
  const { activeCity } = useAppContext();
  const { isAuthenticated, profile, logout } = useAuth();
  const { data: health, loading, refresh } = useHealthCheck();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setDrawerOpen(false);
    showToast({
      tone: "info",
      title: "Signed out",
      message: "Your CitySaathi session has ended.",
    });
    navigate("/login", { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-label="Open navigation menu"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-navy-700 hover:bg-slate-100 lg:hidden"
          >
            {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <Link to="/dashboard">
            <BrandLogo subtitle="Student Travel Companion" />
          </Link>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <span className="hidden items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-navy-700 sm:inline-flex">
            <MapPin className="h-3.5 w-3.5 text-accent-600" />
            {profile?.target_city || activeCity}
          </span>

          <div className="hidden sm:block">
            {loading ? (
              <StatusBadge label="API Checking..." tone="neutral" withDot />
            ) : health ? (
              <StatusBadge label="API Online" tone="success" withDot />
            ) : (
              <button
                type="button"
                onClick={refresh}
                title="Click to re-check backend health"
                className="rounded-full"
              >
                <StatusBadge label="API Offline · Retry" tone="error" withDot />
              </button>
            )}
          </div>

          {isAuthenticated ? (
            <div className="flex items-center gap-2">
              <Link
                to="/profile"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-800 hover:bg-slate-50"
              >
                <User className="h-3.5 w-3.5 text-accent-600" />
                <span className="max-w-[110px] truncate">
                  {profile?.full_name || "Profile"}
                </span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Log out"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-800 hover:bg-slate-50"
            >
              <User className="h-3.5 w-3.5 text-brand-600" />
              <span>Sign In</span>
            </Link>
          )}
        </div>
      </div>

      {drawerOpen && (
        <nav
          aria-label="Mobile drawer navigation"
          className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden"
        >
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {APP_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  `flex min-h-[42px] items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                    isActive
                      ? "bg-accent-50 text-accent-700"
                      : "text-navy-700 hover:bg-slate-100"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
