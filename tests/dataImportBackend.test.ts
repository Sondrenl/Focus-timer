// @vitest-environment edge-runtime
import { describe, it, expect } from "vitest";
import { api } from "../convex/_generated/api";
import { createConvexTest, createAuthenticatedTestUser } from "./helpers/authTestHelper";

type AuthUser = Awaited<ReturnType<typeof createAuthenticatedTestUser>>["asUser"];
const mkSession = (completedAt: string, extra: Record<string, unknown> = {}) => ({
  sessionType: "WORK" as const,
  durationSeconds: 1500,
  completedAt,
  ...extra,
});
const mkCup = (date: string, createdAt?: string, extra: Record<string, unknown> = {}) => ({
  date,
  ...(createdAt ? { createdAt } : {}),
  ...extra,
});
const runMerge = (
  asUser: AuthUser,
  patch: {
    tags?: Array<{ id?: string; name: string; color: string }>;
    sessions?: ReturnType<typeof mkSession>[];
    coffeeCups?: ReturnType<typeof mkCup>[];
  }
) =>
  asUser.mutation(api.migrations.importBackup, {
    mode: "merge",
    tags: patch.tags ?? [],
    sessions: patch.sessions ?? [],
    coffeeCups: patch.coffeeCups ?? [],
  });

describe("Data Import Backend (convex/migrations.ts & convex/coffee.ts)", () => {
  it("returns exact added counts on initial merge and zero on duplicate re-import", async () => {
    const { asUser } = await createAuthenticatedTestUser(createConvexTest());
    const payload = {
      tags: [
        { id: "ext-new", name: "Physics", color: "#42A5F5" },
        { id: "ext-study", name: "Study & Learning", color: "#000000" },
      ],
      sessions: [
        mkSession("2026-03-10T09:00:00.000Z", { id: "s-1", tagId: "ext-new" }),
        mkSession("2026-03-10T10:00:00.000Z", { id: "s-2", tagId: "ext-study" }),
      ],
      coffeeCups: [mkCup("2026-03-10", "2026-03-10T09:15:00.000Z", { id: "c-1", tagId: "ext-new" })],
    };

    expect(await runMerge(asUser, payload)).toEqual({ success: true, tagsAdded: 1, sessionsAdded: 2, coffeeAdded: 1 });
    expect(await runMerge(asUser, payload)).toEqual({ success: true, tagsAdded: 0, sessionsAdded: 0, coffeeAdded: 0 });
  });

  it("handles chunked >2000 record backups with duplicate-named tags and exact total counts", async () => {
    const { asUser } = await createAuthenticatedTestUser(createConvexTest());
    const baseMs = Date.parse("2025-01-01T00:00:00.000Z");
    const tags = [
      { id: "ext-study-id", name: "Study & Learning", color: "#5C6BC0" },
      { id: "ext-custom-id", name: "Deep Reading", color: "#7E57C2" },
    ];
    const sessions = Array.from({ length: 2500 }, (_, i) =>
      mkSession(new Date(baseMs + i * 2 * 60_000).toISOString(), {
        id: `bulk-s-${i}`,
        tagId: i % 2 === 0 ? "ext-study-id" : "ext-custom-id",
      })
    );
    const coffeeCups = Array.from({ length: 500 }, (_, i) => {
      const date = new Date(baseMs + Math.floor(i / 5) * 86_400_000).toISOString().slice(0, 10);
      return mkCup(date, `${date}T08:${String(i % 5).padStart(2, "0")}:00.000Z`, {
        id: `bulk-c-${i}`,
        tagId: i % 2 === 0 ? "ext-study-id" : "ext-custom-id",
      });
    });

    const chunkSize = 400;
    const runAllChunks = async () => {
      const totals = { tagsAdded: 0, sessionsAdded: 0, coffeeAdded: 0 };
      const maxChunks = Math.max(Math.ceil(sessions.length / chunkSize), Math.ceil(coffeeCups.length / chunkSize));
      for (let i = 0; i < maxChunks; i++) {
        const res = await runMerge(asUser, {
          tags,
          sessions: sessions.slice(i * chunkSize, (i + 1) * chunkSize),
          coffeeCups: coffeeCups.slice(i * chunkSize, (i + 1) * chunkSize),
        });
        totals.tagsAdded += res.tagsAdded;
        totals.sessionsAdded += res.sessionsAdded;
        totals.coffeeAdded += res.coffeeAdded;
      }
      return totals;
    };

    expect(await runAllChunks()).toEqual({ tagsAdded: 1, sessionsAdded: 2500, coffeeAdded: 500 });

    const deepReadingTag = (await asUser.query(api.users.current, {}))?.tags.find((tg) => tg.name === "Deep Reading");
    expect(deepReadingTag).toBeDefined();
    const lateSessions = await asUser.query(api.sessions.list, {
      startDate: sessions[2498].completedAt,
      endDate: sessions[2499].completedAt,
    });
    expect(lateSessions?.find((s) => s.completedAt === sessions[2498].completedAt)?.tagId).toBe("tag-study");
    expect(lateSessions?.find((s) => s.completedAt === sessions[2499].completedAt)?.tagId).toBe(deepReadingTag?.id);

    expect(await runAllChunks()).toEqual({ tagsAdded: 0, sessionsAdded: 0, coffeeAdded: 0 });
  });

  it("enforces the 50 coffee cups/day cap including existing cups and >32 distinct dates", async () => {
    const { asUser } = await createAuthenticatedTestUser(createConvexTest());
    const seedExisting = async (date: string, count: number, hour: string) => {
      for (let i = 0; i < count; i++) {
        await asUser.mutation(api.coffee.addCup, { date, createdAt: `${date}T${hour}:${String(i).padStart(2, "0")}:00.000Z` });
      }
    };

    const sixtyFive = Array.from({ length: 65 }, (_, i) =>
      mkCup("2026-03-01", `2026-03-01T${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00.000Z`)
    );
    expect((await runMerge(asUser, { coffeeCups: sixtyFive })).coffeeAdded).toBe(50);

    await seedExisting("2026-03-02", 45, "07");
    const tenMore = Array.from({ length: 10 }, (_, i) => mkCup("2026-03-02", `2026-03-02T10:${String(i).padStart(2, "0")}:00.000Z`));
    expect((await runMerge(asUser, { coffeeCups: tenMore })).coffeeAdded).toBe(5);

    const baseMs = Date.parse("2025-06-01T00:00:00.000Z");
    const multiDateCups: ReturnType<typeof mkCup>[] = [];
    for (let d = 0; d < 40; d++) {
      const date = new Date(baseMs + d * 86_400_000).toISOString().slice(0, 10);
      if (d === 39) {
        await seedExisting(date, 45, "06");
        for (let i = 0; i < 10; i++) multiDateCups.push(mkCup(date, `${date}T11:${String(i).padStart(2, "0")}:00.000Z`));
      } else {
        multiDateCups.push(mkCup(date, `${date}T08:00:00.000Z`));
      }
    }
    expect((await runMerge(asUser, { coffeeCups: multiDateCups })).coffeeAdded).toBe(44);
  });

  it("enforces ±45s O(N) session deduplication boundaries and timerRunId semantics", async () => {
    const { asUser } = await createAuthenticatedTestUser(createConvexTest());
    const baseMs = Date.parse("2026-03-10T10:00:00.000Z");
    const res = await runMerge(asUser, {
      sessions: [
        mkSession(new Date(baseMs).toISOString(), { timerRunId: "run-a" }),
        mkSession(new Date(baseMs + 44_000).toISOString()), // dup of run-a
        mkSession(new Date(baseMs + 20_000).toISOString(), { timerRunId: "run-b" }), // distinct runId
        mkSession(new Date(baseMs + 7_200_000).toISOString(), { timerRunId: "run-a" }), // dup runId
        mkSession(new Date(baseMs).toISOString(), { timerRunId: "run-same-ms" }), // same ms, distinct runId
        mkSession(new Date(baseMs + 66_000).toISOString()), // outside ±45s of run-a & run-b
      ],
    });
    expect(res.sessionsAdded).toBe(4);
  });

  it("validates calendar dates and rejects out-of-bounds future, rollover, or pre-epoch timestamps", async () => {
    const { asUser } = await createAuthenticatedTestUser(createConvexTest());
    await expect(asUser.mutation(api.coffee.addCup, { date: "2026-02-29" })).rejects.toThrow("Invalid date format: must be YYYY-MM-DD.");
    await expect(asUser.mutation(api.coffee.addCup, { date: "2026-04-31" })).rejects.toThrow("Invalid date format: must be YYYY-MM-DD.");

    const todayKey = new Date().toISOString().slice(0, 10);
    const futureIso = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const res = await runMerge(asUser, {
      sessions: [
        mkSession("2024-02-29T10:00:00.000Z"), // valid leap day
        mkSession("2026-02-30T10:00:00.000Z"), // rollover
        mkSession(futureIso),
        mkSession("1969-12-31T23:59:59.000Z"), // pre-epoch
      ],
      coffeeCups: [
        mkCup(todayKey), // omitted createdAt -> deterministic fallback <= nowMs
        mkCup("2024-02-29", "2024-02-29T09:00:00.000Z"),
        mkCup("2026-02-29", "2026-02-28T09:00:00.000Z"),
        mkCup("2026-02-30"),
        mkCup("2026-04-31"),
        mkCup("2026-13-01"),
        mkCup("2099-01-01"),
        mkCup(todayKey, futureIso),
      ],
    });
    expect(res.sessionsAdded).toBe(1);
    expect(res.coffeeAdded).toBe(2);
    expect((await runMerge(asUser, { coffeeCups: [mkCup(todayKey)] })).coffeeAdded).toBe(0);
  });

  it("rejects unauthenticated imports, isolates users, and drops invalid durations", async () => {
    const t = createConvexTest();
    await expect(runMerge(t as unknown as AuthUser, {})).rejects.toThrow("Unauthorized");

    const { asUser: asUserA } = await createAuthenticatedTestUser(t, { email: "import-a@example.com", sub: "sub-import-a", name: "Alice" });
    const { asUser: asUserB } = await createAuthenticatedTestUser(t, { email: "import-b@example.com", sub: "sub-import-b", name: "Bob" });

    await asUserB.mutation(api.tags.create, { id: "bob-tag", name: "Bob Private", color: "#3B82F6" });
    await asUserB.mutation(api.sessions.record, { tagId: "bob-tag", sessionType: "WORK", durationSeconds: 1500, completedAt: "2026-03-10T09:00:00.000Z" });

    const resA = await runMerge(asUserA, {
      sessions: [
        mkSession("2026-03-10T10:00:00.000Z", { durationSeconds: 0 }),
        mkSession("2026-03-10T11:00:00.000Z", { durationSeconds: -60 }),
        mkSession("2026-03-10T12:00:00.000Z", { durationSeconds: 86400 * 8 }),
        mkSession("2026-03-10T09:00:00.000Z", { tagId: "bob-tag" }),
      ],
    });

    expect(resA.sessionsAdded).toBe(1);
    expect((await asUserA.query(api.sessions.list, {}))?.[0].tagId).toBeNull();
    expect((await asUserB.query(api.sessions.list, {}))?.[0].tagId).toBe("bob-tag");
  });
});
