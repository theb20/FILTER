import { beforeEach, describe, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../lib/api.js", () => ({ request }));

import { useAuth } from "./authStore.js";

const authenticatedState = {
  status: "authenticated",
  user: { id: "customer-1" },
  accessToken: "expired-token",
};

describe("customer session refresh", () => {
  beforeEach(() => {
    request.mockReset();
    useAuth.setState(authenticatedState);
  });

  it("shares one refresh between concurrent requests after access-token expiry", async () => {
    let resolveRefresh;
    const refresh = new Promise((resolve) => { resolveRefresh = resolve; });
    request.mockImplementation((path, options = {}) => {
      if (path === "/auth/refresh") return refresh;
      if (options.token === "expired-token") return Promise.resolve({ ok: false, status: 401 });
      return Promise.resolve({ ok: true, status: 200, data: { path } });
    });

    const first = useAuth.getState().call("/orders");
    const second = useAuth.getState().call("/profile");

    await vi.waitFor(() => {
      expect(request.mock.calls.filter(([path]) => path === "/auth/refresh")).toHaveLength(1);
    });
    resolveRefresh({ ok: true, status: 200, data: { accessToken: "fresh-token" } });

    await expect(Promise.all([first, second])).resolves.toEqual([
      { ok: true, status: 200, data: { path: "/orders" } },
      { ok: true, status: 200, data: { path: "/profile" } },
    ]);
    expect(useAuth.getState().accessToken).toBe("fresh-token");
    expect(request.mock.calls.filter(([path]) => path === "/auth/refresh")).toHaveLength(1);
  });

  it("does not sign the customer out when refresh is temporarily rate-limited", async () => {
    request.mockImplementation((path) => path === "/auth/refresh"
      ? Promise.resolve({ ok: false, status: 429 })
      : Promise.resolve({ ok: false, status: 401 }));

    await useAuth.getState().call("/orders");

    expect(useAuth.getState()).toMatchObject(authenticatedState);
  });
});
