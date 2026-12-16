import { describe, expect, it } from "vitest";
import { canAccessMikuRoute, isMikuOwnerRoute, isMikuPublicRoute } from "../lib/miku-api/route-access";

describe("Miku route access", () => {
  it("allows only the intended unauthenticated entry routes", () => {
    expect(isMikuPublicRoute("/login")).toBe(true);
    expect(isMikuPublicRoute("/register")).toBe(true);
    expect(isMikuPublicRoute("/oauth/callback")).toBe(true);
    expect(isMikuPublicRoute("/")).toBe(false);
    expect(isMikuPublicRoute("/owner")).toBe(false);
  });

  it("keeps dashboard and personal pages hidden until authentication is confirmed", () => {
    expect(canAccessMikuRoute("/", "unknown")).toBe(false);
    expect(canAccessMikuRoute("/(tabs)/host", "guest")).toBe(false);
    expect(canAccessMikuRoute("/wallet", "USER")).toBe(true);
    expect(canAccessMikuRoute("/host", "SUB_ADMIN")).toBe(true);
  });

  it("limits the complete Owner route family to the OWNER role", () => {
    expect(isMikuOwnerRoute("/owner")).toBe(true);
    expect(isMikuOwnerRoute("/owner/roles")).toBe(true);
    expect(isMikuOwnerRoute("/owner/nodes")).toBe(true);
    expect(canAccessMikuRoute("/owner", "OWNER")).toBe(true);
    expect(canAccessMikuRoute("/owner/audit", "USER")).toBe(false);
    expect(canAccessMikuRoute("/owner/roles", "SUB_ADMIN")).toBe(false);
    expect(canAccessMikuRoute("/owner/nodes", "guest")).toBe(false);
  });

  it("allows a bootstrap session only on the required password-change screen", () => {
    expect(canAccessMikuRoute("/change-password", "password-change-required")).toBe(true);
    expect(canAccessMikuRoute("/", "password-change-required")).toBe(false);
    expect(canAccessMikuRoute("/owner", "password-change-required")).toBe(false);
    expect(canAccessMikuRoute("/change-password", "guest")).toBe(false);
  });
});
