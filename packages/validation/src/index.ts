import { z } from "zod";
import type { CreateShareRequest, CreateTripRequest } from "@tripos/shared-types";

const httpsUrl = z.url({ protocol: /^https$/ }).max(2048);
const date = z.iso.date();

export const createShareSchema = z
  .object({
    sourceUrl: httpsUrl.nullish(),
    sharedText: z.string().max(10_000).nullish(),
    readNotes: z.string().max(2000).nullish(),
    platform: z.enum(["instagram", "tiktok", "youtube", "other"]).optional(),
    locale: z.string().default("en"),
    mediaAssetIds: z.array(z.uuid()).max(10).optional(),
  })
  .refine((v) => Boolean(v.sourceUrl || v.sharedText?.trim() || v.mediaAssetIds?.length), {
    message: "Provide sourceUrl, sharedText or at least one mediaAssetId",
  }) satisfies z.ZodType<CreateShareRequest, unknown>;

export const idempotencyKeySchema = z.string().min(8).max(128);

export const confirmCandidatesSchema = z.object({
  decisions: z
    .array(z.object({
      candidateId: z.uuid(),
      decision: z.enum(["save", "reject", "needs_review"]),
      collectionId: z.uuid().nullish(),
    }))
    .min(1).max(100),
});

export const createCollectionSchema = z.object({
  title: z.string().min(1).max(80),
  description: z.string().max(1000).nullish(),
});

export const addCollectionPlaceSchema = z.object({
  placeId: z.uuid(),
  note: z.string().max(1000).nullish(),
});

export const createTripSchema = z
  .object({
    title: z.string().min(1).max(120),
    destinationCity: z.string().nullish(),
    destinationCountry: z.string().nullish(),
    startsOn: date.nullish(),
    endsOn: date.nullish(),
  })
  .refine((v) => !v.startsOn || !v.endsOn || v.endsOn >= v.startsOn, {
    message: "endsOn must not be before startsOn", path: ["endsOn"],
  }) satisfies z.ZodType<CreateTripRequest, unknown>;

export const createTripDaySchema = z.object({
  dayNumber: z.int().min(1),
  dayDate: date.nullish(),
  title: z.string().max(120).nullish(),
});
