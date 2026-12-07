import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { generateStoryBlock, type StoryBible, type StoryDay, type StoryRequest, type StoryEpisode } from "@/lib/ai/story-engine";
import { checkRateLimit, clientKeyFrom } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  req: Request,
  context: { params: Promise<{ storyId: string }> },
) {
  const limit = checkRateLimit(clientKeyFrom(req.headers));
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many story requests. Try again in " + limit.retryAfterSeconds + " seconds." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Sign in to continue this story." }, { status: 401 });

  const { storyId } = await context.params;
  const story = await prisma.survivalStory.findFirst({ where: { id: storyId, userId } });
  if (!story) return NextResponse.json({ ok: false, error: "Story not found." }, { status: 404 });
  if (story.currentDay >= 100) return NextResponse.json({ ok: false, error: "This story is already complete." }, { status: 409 });
  if (story.status === "GENERATING") return NextResponse.json({ ok: false, error: "A story block is already being generated." }, { status: 409 });
  if (story.status !== "DRAFT" && story.status !== "IN_PROGRESS") {
    return NextResponse.json({ ok: false, error: "This story cannot be continued in its current state." }, { status: 409 });
  }

  const claim = await prisma.survivalStory.updateMany({
    where: { id: story.id, userId, currentDay: story.currentDay, status: story.status },
    data: { status: "GENERATING" },
  });
  if (claim.count !== 1) {
    return NextResponse.json({ ok: false, error: "Another request is already processing this story. Refresh and try again." }, { status: 409 });
  }

  try {
    const request: StoryRequest = {
      premise: story.premise,
      language: story.language,
      tone: story.tone,
      setting: story.setting ?? "",
      style: story.style,
      audience: story.audience,
    };
    const previousDays = story.days as unknown as StoryDay[];
    const previousShorts = story.shorts as unknown as StoryEpisode[];
    const block = await generateStoryBlock({
      request,
      storyBible: story.storyBible as unknown as StoryBible | null,
      previousDays,
    });
    const allDays = [...previousDays, ...block.days];
    const allShorts = [...previousShorts, block.short];
    const updated = await prisma.survivalStory.update({
      where: { id: story.id },
      data: {
        storyBible: block.storyBible as unknown as Prisma.InputJsonValue,
        days: allDays as unknown as Prisma.InputJsonValue,
        shorts: allShorts as unknown as Prisma.InputJsonValue,
        currentDay: allDays.length,
        status: allDays.length === 100 ? "COMPLETED" : "IN_PROGRESS",
        provider: block.provider,
        model: block.model,
      },
    });
    return NextResponse.json({ ok: true, story: updated }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await prisma.survivalStory.update({
      where: { id: story.id },
      data: { status: story.status },
    }).catch(() => undefined);
    console.error("[api/survival/stories/continue] block failed:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "The next block failed. You can retry." },
      { status: 503 },
    );
  }
}
