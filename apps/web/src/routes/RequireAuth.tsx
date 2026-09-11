import { Navigate } from "react-router-dom";
import { useAuthStore } from "../lib/authStore";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) return <Navigate to="/teacher/login" replace />;
  return <>{children}</>;
}
