import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireUser, DEFAULT_TAGS } from "./authHelper";
import { sanitizeTagColor, MAX_TAG_NAME_LENGTH, MAX_TAGS_PER_USER } from "./tags";
import { TAG_ID_REGEX } from "./timerHelpers";
import {
  MAX_BACKUP_TAGS,
  MAX_BACKUP_SESSIONS,
  MAX_BACKUP_COFFEE_CUPS,
  MAX_COFFEE_CUPS_PER_DAY,
  MAX_SESSION_DURATION_SECONDS,
  SESSION_DEDUP_WINDOW_MS,
  isCalendarDateWithinBounds,
  parseValidBoundedTimestampMs,
  synthesizeFallbackCupCreatedAt,
  createSessionDeduplicator,
} from "./defaultData";

const MERGE_DEDUP_SCAN_LIMIT = 4000;
const MAX_SESSION_DEDUP_BATCHES = 3;
const DIRECT_COFFEE_DATE_QUERY_LIMIT = 32;

function sanitizeOptionalIso(
  raw: string | undefined,
  fallback: string,
  nowMs: number
): string {
  const ms = parseValidBoundedTimestampMs(raw, nowMs);
  return ms === null ? fallback : new Date(ms).toISOString();
}

function mintUniqueTagId(
  validTagIds: Set<string>,
  counter: { value: number }
): string {
  let candidate = `tag-${Date.now()}-${(++counter.value).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  while (validTagIds.has(candidate)) {
    candidate = `tag-${Date.now()}-${(++counter.value).toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }
  return candidate;
}

export const importBackup = mutation({
  args: {
    mode: v.optional(v.literal("merge")),
    tags: v.array(
      v.object({
        id: v.optional(v.string()),
        name: v.string(),
        color: v.string(),
        isArchived: v.optional(v.boolean()),
        createdAt: v.optional(v.string()),
        updatedAt: v.optional(v.string()),
      })
    ),
    sessions: v.array(
      v.object({
        id: v.optional(v.string()),
        tagId: v.optional(v.union(v.string(), v.null())),
        sessionType: v.union(
          v.literal("WORK"),
          v.literal("SHORT_BREAK"),
          v.literal("LONG_BREAK")
        ),
        durationSeconds: v.number(),
        completedAt: v.string(),
        timerRunId: v.optional(v.union(v.string(), v.null())),
      })
    ),
    coffeeCups: v.optional(
      v.array(
        v.object({
          id: v.optional(v.string()),
          date: v.string(),
          tagId: v.optional(v.union(v.string(), v.null())),
          createdAt: v.optional(v.string()),
        })
      )
    ),
  },
  returns: v.object({
    success: v.boolean(),
    tagsAdded: v.number(),
    sessionsAdded: v.number(),
    coffeeAdded: v.number(),
  }),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, true);
    if (args.tags.length > MAX_BACKUP_TAGS) {
      throw new Error(`Cannot import more than ${MAX_BACKUP_TAGS} tags.`);
    }
    if (args.sessions.length > MAX_BACKUP_SESSIONS) {
      throw new Error("Cannot import more than 10,000 sessions in a single backup.");
    }
    const rawCups = args.coffeeCups ?? [];
    if (rawCups.length > MAX_BACKUP_COFFEE_CUPS) {
      throw new Error("Cannot import more than 10,000 coffee cups in a single backup.");
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const tagIdCounter = { value: 0 };

    const cleanIncomingSessions = args.sessions.flatMap((s) => {
      if (
        !Number.isFinite(s.durationSeconds) ||
        s.durationSeconds <= 0 ||
        s.durationSeconds > MAX_SESSION_DURATION_SECONDS
      ) {
        return [];
      }
      const parsedMs = parseValidBoundedTimestampMs(s.completedAt, nowMs);
      if (parsedMs === null) {
        return [];
      }
      const sanitizedRunId =
        typeof s.timerRunId === "string" && s.timerRunId.trim().length > 0
          ? s.timerRunId.trim().slice(0, 128)
          : undefined;
      return [
        {
          ...s,
          completedAtMs: parsedMs,
          completedAt: new Date(parsedMs).toISOString(),
          timerRunId: sanitizedRunId,
        },
      ];
    });

    const rawCupCount = rawCups.length;
    const cleanIncomingCups = rawCups.flatMap((c, idx) => {
      if (!isCalendarDateWithinBounds(c.date, nowMs)) {
        return [];
      }
      const hasExplicitCreatedAt =
        typeof c.createdAt === "string" && c.createdAt.trim().length > 0;
      let createdAt: string;
      if (hasExplicitCreatedAt) {
        const parsedMs = parseValidBoundedTimestampMs(c.createdAt, nowMs);
        if (parsedMs === null) {
          return [];
        }
        createdAt = new Date(parsedMs).toISOString();
      } else {
        createdAt = synthesizeFallbackCupCreatedAt(c.date, idx, rawCupCount, nowMs);
      }
      return [
        {
          ...c,
          createdAt,
        },
      ];
    });

    const makeSafeTagId = (rawId: string | undefined, validTagIds: Set<string>): string => {
      if (rawId && TAG_ID_REGEX.test(rawId) && !validTagIds.has(rawId)) {
        return rawId;
      }
      return mintUniqueTagId(validTagIds, tagIdCounter);
    };

    const existingTags = user.tags ?? DEFAULT_TAGS;
    const tagMap = new Map<string, (typeof existingTags)[0]>();
    const tagIdRemap = new Map<string, string>();
    const validTagIds = new Set<string>();

    existingTags.forEach((t) => {
      tagMap.set(t.name.toLowerCase().trim(), t);
      tagIdRemap.set(t.id, t.id);
      validTagIds.add(t.id);
    });

    const mergedTags = [...existingTags];
    let tagsAdded = 0;
    for (const incoming of args.tags) {
      const cleanName = incoming.name.trim().slice(0, MAX_TAG_NAME_LENGTH) || "Untitled Tag";
      const key = cleanName.toLowerCase();
      const existingMatch = tagMap.get(key);
      if (existingMatch) {
        if (incoming.id) {
          tagIdRemap.set(incoming.id, existingMatch.id);
        }
      } else {
        const canonicalId = makeSafeTagId(incoming.id, validTagIds);
        const cleanColor = sanitizeTagColor(incoming.color);
        const createdAt = sanitizeOptionalIso(incoming.createdAt, now, nowMs);
        const updatedAt = sanitizeOptionalIso(incoming.updatedAt, createdAt, nowMs);
        const newTag = {
          id: canonicalId,
          name: cleanName,
          color: cleanColor,
          isArchived: incoming.isArchived ?? false,
          createdAt,
          updatedAt,
        };
        tagMap.set(key, newTag);
        if (incoming.id) {
          tagIdRemap.set(incoming.id, canonicalId);
        }
        validTagIds.add(canonicalId);
        mergedTags.push(newTag);
        tagsAdded += 1;
      }
    }

    if (mergedTags.length > MAX_TAGS_PER_USER) {
      throw new Error(`Cannot exceed maximum limit of ${MAX_TAGS_PER_USER} tags.`);
    }

    if (mergedTags.length !== existingTags.length || user.tags === undefined) {
      await ctx.db.patch(user._id, { tags: mergedTags });
    }

    const resolveMergedTagId = (rawTagId?: string | null): string | undefined => {
      if (!rawTagId) return undefined;
      const mapped = tagIdRemap.get(rawTagId) ?? rawTagId;
      return validTagIds.has(mapped) && TAG_ID_REGEX.test(mapped) ? mapped : undefined;
    };

    let sessionsAdded = 0;
    if (cleanIncomingSessions.length > 0) {
      let minIncomingMs = Infinity;
      let maxIncomingMs = -Infinity;
      for (const s of cleanIncomingSessions) {
        if (s.completedAtMs < minIncomingMs) minIncomingMs = s.completedAtMs;
        if (s.completedAtMs > maxIncomingMs) maxIncomingMs = s.completedAtMs;
      }
      const lowerIso = new Date(Math.max(0, minIncomingMs - SESSION_DEDUP_WINDOW_MS)).toISOString();
      const upperIso = new Date(maxIncomingMs + SESSION_DEDUP_WINDOW_MS).toISOString();

      const deduper = createSessionDeduplicator();
      const seenSessionIds = new Set<string>();
      let cursorIso = lowerIso;
      for (let batchIdx = 0; batchIdx < MAX_SESSION_DEDUP_BATCHES; batchIdx++) {
        const batch = await ctx.db
          .query("sessions")
          .withIndex("by_user_completed", (q) =>
            q.eq("userId", user._id).gte("completedAt", cursorIso).lte("completedAt", upperIso)
          )
          .take(MERGE_DEDUP_SCAN_LIMIT);

        let newlySeenInBatch = 0;
        for (const s of batch) {
          if (seenSessionIds.has(s._id)) continue;
          seenSessionIds.add(s._id);
          newlySeenInBatch += 1;
          const ms = Date.parse(s.completedAt);
          if (!Number.isNaN(ms)) {
            deduper.addExisting({
              sessionType: s.sessionType,
              completedAt: s.completedAt,
              completedAtMs: ms,
              timerRunId: s.timerRunId,
            });
          }
        }

        if (batch.length < MERGE_DEDUP_SCAN_LIMIT || newlySeenInBatch === 0) {
          break;
        }
        const lastCompletedAt = batch[batch.length - 1].completedAt;
        if (lastCompletedAt >= upperIso) {
          break;
        }
        cursorIso = lastCompletedAt;
      }

      for (const session of cleanIncomingSessions) {
        if (
          deduper.tryAccept({
            sessionType: session.sessionType,
            completedAt: session.completedAt,
            completedAtMs: session.completedAtMs,
            timerRunId: session.timerRunId,
          })
        ) {
          await ctx.db.insert("sessions", {
            userId: user._id,
            tagId: resolveMergedTagId(session.tagId),
            sessionType: session.sessionType,
            durationSeconds: session.durationSeconds,
            completedAt: session.completedAt,
            ...(session.timerRunId ? { timerRunId: session.timerRunId } : {}),
          });
          sessionsAdded += 1;
        }
      }
    }

    let coffeeAdded = 0;
    if (cleanIncomingCups.length > 0) {
      const distinctDates = new Set(cleanIncomingCups.map((c) => c.date));
      const existingCupKeys = new Set<string>();
      const cupCountByDate = new Map<string, number>();

      const indexExistingCup = (cup: { date: string; createdAt: string }) => {
        existingCupKeys.add(`${cup.date}-${cup.createdAt}`);
        cupCountByDate.set(cup.date, (cupCountByDate.get(cup.date) ?? 0) + 1);
      };

      if (distinctDates.size <= DIRECT_COFFEE_DATE_QUERY_LIMIT) {
        for (const date of distinctDates) {
          const cupsForDate = await ctx.db
            .query("coffee_cups")
            .withIndex("by_user_date", (q) => q.eq("userId", user._id).eq("date", date))
            .take(MAX_COFFEE_CUPS_PER_DAY);
          for (const cup of cupsForDate) {
            indexExistingCup(cup);
          }
        }
      } else {
        const sortedDates = Array.from(distinctDates).sort();
        const minDate = sortedDates[0];
        const maxDate = sortedDates[sortedDates.length - 1];

        const existingCups = await ctx.db
          .query("coffee_cups")
          .withIndex("by_user_date", (q) =>
            q.eq("userId", user._id).gte("date", minDate).lte("date", maxDate)
          )
          .take(MERGE_DEDUP_SCAN_LIMIT);

        if (existingCups.length < MERGE_DEDUP_SCAN_LIMIT) {
          for (const cup of existingCups) {
            indexExistingCup(cup);
          }
        } else {
          const boundaryDate = existingCups[existingCups.length - 1].date;
          for (const cup of existingCups) {
            if (cup.date < boundaryDate) {
              indexExistingCup(cup);
            }
          }
          for (const date of sortedDates) {
            if (date < boundaryDate) continue;
            const cupsForDate = await ctx.db
              .query("coffee_cups")
              .withIndex("by_user_date", (q) => q.eq("userId", user._id).eq("date", date))
              .take(MAX_COFFEE_CUPS_PER_DAY);
            for (const cup of cupsForDate) {
              indexExistingCup(cup);
            }
          }
        }
      }

      for (const cup of cleanIncomingCups) {
        const key = `${cup.date}-${cup.createdAt}`;
        if (existingCupKeys.has(key)) {
          continue;
        }
        const currentDayCount = cupCountByDate.get(cup.date) ?? 0;
        if (currentDayCount >= MAX_COFFEE_CUPS_PER_DAY) {
          continue;
        }
        existingCupKeys.add(key);
        cupCountByDate.set(cup.date, currentDayCount + 1);
        await ctx.db.insert("coffee_cups", {
          userId: user._id,
          date: cup.date,
          tagId: resolveMergedTagId(cup.tagId),
          createdAt: cup.createdAt,
        });
        coffeeAdded += 1;
      }
    }

    return {
      success: true,
      tagsAdded,
      sessionsAdded,
      coffeeAdded,
    };
  },
});
