import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { generateDayScenePack, type StoryBible, type StoryDay, type StoryDayScenePack } from "@/lib/ai/story-engine";
import { checkRateLimit, clientKeyFrom } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  req: Request,
  context: { params: Promise<{ storyId: string; day: string }> },
) {
  const limit = checkRateLimit(clientKeyFrom(req.headers));
  if (!limit.ok) {
    return NextResponse.json({ ok: false, error: "Too many requests. Try again shortly." }, {
      status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });

  const { storyId, day: dayParam } = await context.params;
  const dayNumber = Number(dayParam);
  if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 100) {
    return NextResponse.json({ ok: false, error: "Day must be between 1 and 100." }, { status: 400 });
  }

  const story = await prisma.survivalStory.findFirst({ where: { id: storyId, userId } });
  if (!story) return NextResponse.json({ ok: false, error: "Story not found." }, { status: 404 });
  if (dayNumber > story.currentDay) {
    return NextResponse.json({ ok: false, error: "Generate the story day before its storyboard." }, { status: 409 });
  }

  const days = story.days as unknown as StoryDay[];
  const day = days.find((entry) => entry.day === dayNumber);
  if (!day || !story.storyBible) {
    return NextResponse.json({ ok: false, error: "Story day or continuity bible is missing." }, { status: 409 });
  }

  try {
    const pack = await generateDayScenePack({
      storyBible: story.storyBible as unknown as StoryBible,
      day,
      style: story.style,
      language: story.language,
    });
    const scenePacks = (story.scenePacks && typeof story.scenePacks === "object" && !Array.isArray(story.scenePacks)
      ? story.scenePacks : {}) as Record<string, unknown>;
    const updatedPacks = { ...scenePacks, [String(dayNumber)]: pack };
    await prisma.survivalStory.update({
      where: { id: story.id },
      data: { scenePacks: updatedPacks as Prisma.InputJsonValue },
    });
    return NextResponse.json({ ok: true, scenePack: pack }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/survival/scenes] storyboard generation failed:", error);
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "Storyboard generation failed.",
    }, { status: 503 });
  }
}
