import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { opsActions } from "./db/schema";
import { closeReport, issueSite, openReports, revokeSite } from "./ops";
import { testApp } from "./test-app";

let t: Awaited<ReturnType<typeof testApp>> | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

describe("operations", () => {
  it("issues and revokes site keys; revoked keys get 403 (FR-OP-1)", async () => {
    t = await testApp();
    const { id, key } = await issueSite(t.db, { name: "新博客", origins: ["https://new.example.com"] });
    expect(key).toMatch(/^pk_[\w-]{16}$/);
    const headers = t.headers("device-0001", { "X-Site-Key": key, Origin: "https://new.example.com" });
    const post = () =>
      t!.app.request("/v1/fragments", {
        method: "POST",
        headers,
        body: JSON.stringify({ type: "word", text: "困" }),
      });
    expect((await post()).status).toBe(202);
    await revokeSite(t.db, id, "spam");
    const r = await post();
    expect(r.status).toBe(403);
    expect((await r.json()).error.code).toBe("SITE_FORBIDDEN");
    const log = await t.db.select().from(opsActions);
    expect(log.map((a) => a.kind)).toEqual(["site.issue", "site.revoke"]);
    await expect(revokeSite(t.db, "nope")).rejects.toThrow();
  });

  it("queues reports for review and closes them (FR-OP-3)", async () => {
    t = await testApp();
    const send = (body: unknown) =>
      t!.app.request("/v1/reports", { method: "POST", headers: t!.headers(), body: JSON.stringify(body) });
    const r = await send({ edition: "2026-11-27", layer: "field", fragmentId: "abc", reason: "不当内容" });
    expect(r.status).toBe(202);
    const { reportId } = await r.json();
    expect((await send({ edition: "2026-11-27", reason: "  " })).status).toBe(400);
    expect((await send({ edition: "x", reason: "a" })).status).toBe(400);
    const open = await openReports(t.db);
    expect(open).toMatchObject([
      {
        id: reportId,
        editionDate: "2026-11-27",
        layer: "field",
        fragmentId: "abc",
        reason: "不当内容",
        deviceId: "device-0001",
        status: "open",
      },
    ]);
    await closeReport(t.db, reportId, "checked");
    expect(await openReports(t.db)).toEqual([]);
    expect(
      (await t.db.select().from(opsActions).where(eq(opsActions.kind, "report.close")))[0]?.target,
    ).toEqual({ id: reportId });
  });
});
