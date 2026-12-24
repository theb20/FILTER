import { beforeEach, describe, expect, it, vi } from "vitest";

const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("../store/authStore.js", () => ({ useAuth: { getState: () => ({ call }) } }));

import { syncServerCart } from "./orders.js";

describe("syncServerCart stock conflicts", () => {
  beforeEach(() => call.mockReset());

  it("returns a specific error when the server reports an out-of-stock conflict", async () => {
    call
      .mockResolvedValueOnce({ ok: true, data: { items: [], zoneCode: "", promoCode: "" } })
      .mockResolvedValueOnce({ ok: false, status: 409, code: "OUT_OF_STOCK", fields: [] });

    await expect(syncServerCart({
      items: [{ id: "product-1", quantity: 1 }],
      zone: "",
      promoCode: null,
    })).resolves.toMatchObject({ ok: false, error: "outOfStock", code: "OUT_OF_STOCK" });
  });
});
