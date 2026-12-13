import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "$lib/webapp/publicApi";
import { planHref, readGroupPlans } from "./groupPlans";

const plans = Array.from({ length: 200 }, (_, i) => ({
  id: String(i),
  enabled: false,
  terms: { resource_type: "shared", squad_uuids: ["first", "first"] },
}));
const first = { ok: true, total: 202, plans };
const read = (api: ApiClient["api"]) => readGroupPlans(api, new AbortController().signal);

describe("current group template references", () => {
  it("keeps disabled plans, skips pools, deduplicates IDs and locates the correct page", async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce({
        ...first,
        plans: [
          { id: "pool", terms: { resource_type: "dedicated", squad_uuids: [] } },
          { id: "target", terms: { resource_type: "shared", squad_uuids: ["first", "second"] } },
        ],
      });
    const groups = await read(call);
    if (typeof groups === "string") throw new Error(groups);
    expect(groups.get("first")).toHaveLength(201);
    expect(groups.get("second")).toHaveLength(1);
    expect(call.mock.calls[1][0]).toContain("offset=200&archived=false");
    const link = new URL(
      planHref(
        "https://example.test/admin/nodes?node_id=old&nodes_q=foo",
        "/demo",
        groups.get("second")![0]
      )
    );
    expect(link.pathname).toBe("/demo/admin/service-plans");
    expect(Object.fromEntries(link.searchParams)).toEqual({
      section: "service-plans",
      focus_plan: "target",
      plans_page: "8",
      nodes_q: "foo",
    });
  });
  it.each([
    { ...first, plans: [] },
    { ...first, plans: plans.slice(0, 2) },
    { ...first, total: 200 },
    { ok: false, error: "unavailable" },
  ])("rejects partial or shifting results %#", async (next) => {
    const call = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(next);
    expect(await read(call)).toBe("unknown");
  });
  it("lets the workbench clear all panels on access denial", async () => {
    const api = vi.fn().mockResolvedValue({ ok: false, error: "forbidden" });
    await expect(
      readGroupPlans(api, new AbortController().signal, { propagateDenied: true })
    ).rejects.toMatchObject({ error: "forbidden" });
  });
  it("distinguishes empty from unavailable", async () => {
    expect(await read(vi.fn().mockResolvedValue({ ok: true, plans: [], total: 0 }))).toEqual(
      new Map()
    );
    expect(await read(vi.fn().mockRejectedValue(new Error()))).toBe("unknown");
  });
});
