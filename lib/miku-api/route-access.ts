import type { MikuRole } from "./client";

export type MikuRouteAuthState = "unknown" | "guest" | "password-change-required" | MikuRole;

export function isMikuPublicRoute(pathname: string): boolean {
  return pathname === "/login" || pathname === "/register" || pathname === "/oauth/callback";
}

export function isMikuOwnerRoute(pathname: string): boolean {
  return pathname === "/owner" || pathname.startsWith("/owner/");
}

export function canAccessMikuRoute(pathname: string, authState: MikuRouteAuthState): boolean {
  if (isMikuPublicRoute(pathname)) return true;
  if (authState === "password-change-required") return pathname === "/change-password";
  if (authState === "OWNER" || authState === "SUB_ADMIN" || authState === "USER") {
    return !isMikuOwnerRoute(pathname) || authState === "OWNER";
  }
  return false;
}
