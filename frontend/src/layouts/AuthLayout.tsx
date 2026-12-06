import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { BrandLogo } from "@/components/BrandLogo";
import { useAuth } from "@/hooks/useAuth";

interface AuthLayoutProps {
  children: ReactNode;
}

export function AuthLayout({ children }: AuthLayoutProps) {
  const { isAuthenticated } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-navy-800">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/">
            <BrandLogo subtitle="Chennai Student Companion" />
          </Link>
          <Link
            to={isAuthenticated ? "/dashboard" : "/login"}
            className="text-xs font-semibold text-accent-600 hover:text-accent-700 hover:underline"
          >
            {isAuthenticated ? "Explore Dashboard →" : "Student Sign In →"}
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="w-full max-w-md">{children}</div>
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 py-4 text-center text-xs text-slate-500">
        Your city may be new, but travelling shouldn&apos;t be difficult.
      </footer>
    </div>
  );
}
