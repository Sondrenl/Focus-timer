// @vitest-environment edge-runtime
import { describe, it, expect } from "vitest";
import { api } from "../convex/_generated/api";
import { createConvexTest, createAuthenticatedTestUser } from "./helpers/authTestHelper";

describe("Data Import Backend (convex/migrations.ts & convex/coffee.ts)", () => {
  it("returns exact added counts on initial merge and zero on duplicate re-import", async () => {
    const t = createConvexTest();
    const { asUser } = await createAuthenticatedTestUser(t);

    const payload = {
      mode: "merge" as const,
      tags: [
        { id: "ext-new", name: "Physics", color: "#42A5F5" },
        { id: "ext-study", name: "Study & Learning", color: "#000000" }, // duplicate name
      ],
      sessions: [
        {
          id: "s-1",
          tagId: "ext-new",
          sessionType: "WORK" as const,
          durationSeconds: 1500,
          completedAt: "2026-03-10T09:00:00.000Z",
        },
        {
          id: "s-2",
          tagId: "ext-study",
          sessionType: "WORK" as const,
          durationSeconds: 1500,
          completedAt: "2026-03-10T10:00:00.000Z",
        },
      ],
      coffeeCups: [
        {
          id: "c-1",
          date: "2026-03-10",
          tagId: "ext-new",
          createdAt: "2026-03-10T09:15:00.000Z",
        },
      ],
    };

    const first = await asUser.mutation(api.migrations.importBackup, payload);
    expect(first).toEqual({
      success: true,
      tagsAdded: 1,
      sessionsAdded: 2,
      coffeeAdded: 1,
    });

    const second = await asUser.mutation(api.migrations.importBackup, payload);
    expect(second).toEqual({
      success: true,
      tagsAdded: 0,
      sessionsAdded: 0,
      coffeeAdded: 0,
    });
  });

  it("handles chunked >2000 record backups with duplicate-named tags and exact total counts", async () => {
    const t = createConvexTest();
    const { asUser } = await createAuthenticatedTestUser(t);

    const baseMs = Date.parse("2025-01-01T00:00:00.000Z");
    const tags = [
      { id: "ext-study-id", name: "Study & Learning", color: "#5C6BC0" },
      { id: "ext-custom-id", name: "Deep Reading", color: "#7E57C2" },
    ];

    const sessions = Array.from({ length: 2500 }, (_, i) => ({
      id: `bulk-s-${i}`,
      tagId: i % 2 === 0 ? "ext-study-id" : "ext-custom-id",
      sessionType: "WORK" as const,
      durationSeconds: 1500,
      completedAt: new Date(baseMs + i * 2 * 60_000).toISOString(),
    }));

    const coffeeCups = Array.from({ length: 500 }, (_, i) => {
      const dayOffset = Math.floor(i / 5);
      const cupIdx = i % 5;
      const date = new Date(baseMs + dayOffset * 86_400_000).toISOString().slice(0, 10);
      return {
        id: `bulk-c-${i}`,
        date,
        tagId: i % 2 === 0 ? "ext-study-id" : "ext-custom-id",
        createdAt: `${date}T08:${String(cupIdx).padStart(2, "0")}:00.000Z`,
      };
    });

    const chunkSize = 400;
    const maxChunks = Math.max(
      Math.ceil(sessions.length / chunkSize),
      Math.ceil(coffeeCups.length / chunkSize)
    );

    let totalTags = 0;
    let totalSessions = 0;
    let totalCoffee = 0;

    for (let i = 0; i < maxChunks; i++) {
      const res = await asUser.mutation(api.migrations.importBackup, {
        mode: "merge",
        tags,
        sessions: sessions.slice(i * chunkSize, (i + 1) * chunkSize),
        coffeeCups: coffeeCups.slice(i * chunkSize, (i + 1) * chunkSize),
      });
      totalTags += res.tagsAdded;
      totalSessions += res.sessionsAdded;
      totalCoffee += res.coffeeAdded;
    }

    expect(totalTags).toBe(1);
    expect(totalSessions).toBe(2500);
    expect(totalCoffee).toBe(500);

    // Verify tag remapping persisted on later chunks (chunk > 0)
    const user = await asUser.query(api.users.current, {});
    const deepReadingTag = user?.tags.find((tg) => tg.name === "Deep Reading");
    expect(deepReadingTag).toBeDefined();

    const lateSessions = await asUser.query(api.sessions.list, {
      startDate: sessions[2498].completedAt,
      endDate: sessions[2499].completedAt,
    });
    expect(lateSessions?.find((s) => s.completedAt === sessions[2498].completedAt)?.tagId).toBe("tag-study");
    expect(lateSessions?.find((s) => s.completedAt === sessions[2499].completedAt)?.tagId).toBe(deepReadingTag?.id);

    // Re-importing every chunk returns 0 across the board
    let rerunSessions = 0;
    let rerunCoffee = 0;
    for (let i = 0; i < maxChunks; i++) {
      const res = await asUser.mutation(api.migrations.importBackup, {
        mode: "merge",
        tags,
        sessions: sessions.slice(i * chunkSize, (i + 1) * chunkSize),
        coffeeCups: coffeeCups.slice(i * chunkSize, (i + 1) * chunkSize),
      });
      rerunSessions += res.sessionsAdded;
      rerunCoffee += res.coffeeAdded;
    }
    expect(rerunSessions).toBe(0);
    expect(rerunCoffee).toBe(0);
  });

  it("enforces the 50 coffee cups/day cap on server imports including existing cups and >32 distinct dates", async () => {
    const t = createConvexTest();
    const { asUser } = await createAuthenticatedTestUser(t);

    // Single import with 65 cups on one date -> caps at 50
    const sixtyFiveCups = Array.from({ length: 65 }, (_, i) => ({
      date: "2026-03-01",
      createdAt: `2026-03-01T${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00.000Z`,
    }));
    const first = await asUser.mutation(api.migrations.importBackup, {
      mode: "merge",
      tags: [],
      sessions: [],
      coffeeCups: sixtyFiveCups,
    });
    expect(first.coffeeAdded).toBe(50);

    // Existing 45 cups + 10 imported on same date -> only 5 added
    for (let i = 0; i < 45; i++) {
      await asUser.mutation(api.coffee.addCup, {
        date: "2026-03-02",
        createdAt: `2026-03-02T07:${String(i).padStart(2, "0")}:00.000Z`,
      });
    }
    const tenMore = Array.from({ length: 10 }, (_, i) => ({
      date: "2026-03-02",
      createdAt: `2026-03-02T10:${String(i).padStart(2, "0")}:00.000Z`,
    }));
    const second = await asUser.mutation(api.migrations.importBackup, {
      mode: "merge",
      tags: [],
      sessions: [],
      coffeeCups: tenMore,
    });
    expect(second.coffeeAdded).toBe(5);

    // >32 distinct dates: 40 dates with 2 cups each (last date gets 45 existing + 10 incoming)
    const multiDateCups: Array<{ date: string; createdAt: string }> = [];
    const baseMs = Date.parse("2025-06-01T00:00:00.000Z");
    for (let d = 0; d < 40; d++) {
      const date = new Date(baseMs + d * 86_400_000).toISOString().slice(0, 10);
      if (d === 39) {
        for (let i = 0; i < 45; i++) {
          await asUser.mutation(api.coffee.addCup, {
            date,
            createdAt: `${date}T06:${String(i).padStart(2, "0")}:00.000Z`,
          });
        }
        for (let i = 0; i < 10; i++) {
          multiDateCups.push({
            date,
            createdAt: `${date}T11:${String(i).padStart(2, "0")}:00.000Z`,
          });
        }
      } else {
        multiDateCups.push({ date, createdAt: `${date}T08:00:00.000Z` });
      }
    }
    const third = await asUser.mutation(api.migrations.importBackup, {
      mode: "merge",
      tags: [],
      sessions: [],
      coffeeCups: multiDateCups,
    });
    expect(third.coffeeAdded).toBe(39 + 5);
  });

  it("enforces ±45s O(N) session deduplication boundaries and timerRunId semantics", async () => {
    const t = createConvexTest();
    const { asUser } = await createAuthenticatedTestUser(t);

    const baseMs = Date.parse("2026-03-10T10:00:00.000Z");
    const res = await asUser.mutation(api.migrations.importBackup, {
      mode: "merge",
      tags: [],
      sessions: [
        {
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: new Date(baseMs).toISOString(),
          timerRunId: "run-a",
        },
        {
          // 44s later, no timerRunId -> duplicate of run-a
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: new Date(baseMs + 44_000).toISOString(),
        },
        {
          // 20s later, distinct timerRunId -> accepted
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: new Date(baseMs + 20_000).toISOString(),
          timerRunId: "run-b",
        },
        {
          // 2 hours later, identical timerRunId -> duplicate
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: new Date(baseMs + 7_200_000).toISOString(),
          timerRunId: "run-a",
        },
        {
          // Exact same millisecond as run-a, distinct timerRunId -> accepted
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: new Date(baseMs).toISOString(),
          timerRunId: "run-same-ms",
        },
        {
          // 66s after run-a and 46s after run-b, no timerRunId -> accepted
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: new Date(baseMs + 66_000).toISOString(),
        },
      ],
      coffeeCups: [],
    });

    expect(res.sessionsAdded).toBe(4);
  });

  it("validates calendar dates and rejects out-of-bounds future or rollover timestamps", async () => {
    const t = createConvexTest();
    const { asUser } = await createAuthenticatedTestUser(t);

    // coffee.addCup rejects invalid calendar dates
    await expect(
      asUser.mutation(api.coffee.addCup, { date: "2026-02-29" })
    ).rejects.toThrow("Invalid date format: must be YYYY-MM-DD.");
    await expect(
      asUser.mutation(api.coffee.addCup, { date: "2026-04-31" })
    ).rejects.toThrow("Invalid date format: must be YYYY-MM-DD.");

    const todayKey = new Date().toISOString().slice(0, 10);
    const futureIso = new Date(Date.now() + 2 * 86_400_000).toISOString();

    const res = await asUser.mutation(api.migrations.importBackup, {
      mode: "merge",
      tags: [],
      sessions: [
        // valid leap day
        {
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: "2024-02-29T10:00:00.000Z",
        },
        // rollover date
        {
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: "2026-02-30T10:00:00.000Z",
        },
        // future timestamp
        {
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: futureIso,
        },
        // pre-epoch timestamp
        {
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: "1969-12-31T23:59:59.000Z",
        },
      ],
      coffeeCups: [
        // today with omitted createdAt -> synthesized <= nowMs (index 0)
        { date: todayKey },
        // valid leap day
        { date: "2024-02-29", createdAt: "2024-02-29T09:00:00.000Z" },
        // invalid calendar dates
        { date: "2026-02-29", createdAt: "2026-02-28T09:00:00.000Z" },
        { date: "2026-02-30" },
        { date: "2026-04-31" },
        { date: "2026-13-01" },
        // future date
        { date: "2099-01-01" },
        // valid date with future explicit createdAt
        { date: todayKey, createdAt: futureIso },
      ],
    });

    expect(res.sessionsAdded).toBe(1);
    expect(res.coffeeAdded).toBe(2);

    // Re-importing the omitted-createdAt cup for today must deduplicate (0 added)
    const rerunToday = await asUser.mutation(api.migrations.importBackup, {
      mode: "merge",
      tags: [],
      sessions: [],
      coffeeCups: [{ date: todayKey }],
    });
    expect(rerunToday.coffeeAdded).toBe(0);
  });

  it("rejects unauthenticated imports, isolates users, and drops invalid durations", async () => {
    const t = createConvexTest();
    await expect(
      t.mutation(api.migrations.importBackup, {
        mode: "merge",
        tags: [],
        sessions: [],
        coffeeCups: [],
      })
    ).rejects.toThrow("Unauthorized");

    const { asUser: asUserA } = await createAuthenticatedTestUser(t, {
      email: "import-a@example.com",
      sub: "sub-import-a",
      name: "Alice",
    });
    const { asUser: asUserB } = await createAuthenticatedTestUser(t, {
      email: "import-b@example.com",
      sub: "sub-import-b",
      name: "Bob",
    });

    await asUserB.mutation(api.tags.create, { id: "bob-tag", name: "Bob Private", color: "#3B82F6" });
    await asUserB.mutation(api.sessions.record, {
      tagId: "bob-tag",
      sessionType: "WORK",
      durationSeconds: 1500,
      completedAt: "2026-03-10T09:00:00.000Z",
    });

    const resA = await asUserA.mutation(api.migrations.importBackup, {
      mode: "merge",
      tags: [],
      sessions: [
        { sessionType: "WORK", durationSeconds: 0, completedAt: "2026-03-10T10:00:00.000Z" },
        { sessionType: "WORK", durationSeconds: -60, completedAt: "2026-03-10T11:00:00.000Z" },
        { sessionType: "WORK", durationSeconds: 86400 * 8, completedAt: "2026-03-10T12:00:00.000Z" },
        {
          tagId: "bob-tag",
          sessionType: "WORK",
          durationSeconds: 1500,
          completedAt: "2026-03-10T09:00:00.000Z",
        },
      ],
      coffeeCups: [],
    });

    expect(resA.sessionsAdded).toBe(1);
    const sessionsA = await asUserA.query(api.sessions.list, {});
    expect(sessionsA).toHaveLength(1);
    expect(sessionsA?.[0].tagId).toBeNull();
    const sessionsB = await asUserB.query(api.sessions.list, {});
    expect(sessionsB).toHaveLength(1);
    expect(sessionsB?.[0].tagId).toBe("bob-tag");
  });
});
