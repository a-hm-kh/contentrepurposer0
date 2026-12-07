import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { generateStoryBlock, type StoryRequest } from "@/lib/ai/story-engine";
import { checkRateLimit, clientKeyFrom } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}


export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Sign in to view your stories." }, { status: 401 });
  const stories = await prisma.survivalStory.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, premise: true, status: true, currentDay: true, createdAt: true, updatedAt: true },
  });
  return NextResponse.json({ ok: true, stories }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const limit = checkRateLimit(clientKeyFrom(req.headers));
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many story requests. Try again in " + limit.retryAfterSeconds + " seconds." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Sign in to create a story." }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON request." }, { status: 400 });
  }

  const request: StoryRequest = {
    premise: text(body.premise),
    language: text(body.language, "English"),
    tone: text(body.tone, "cinematic, suspenseful, realistic"),
    setting: text(body.setting),
    style: text(body.style, "grounded cinematic survival story"),
    audience: text(body.audience, "general YouTube audience"),
  };
  if (request.premise.length < 20 || request.premise.length > 8000) {
    return NextResponse.json({ ok: false, error: "Premise must be between 20 and 8,000 characters." }, { status: 400 });
  }

  const story = await prisma.survivalStory.create({
    data: {
      userId,
      title: "100 Days to Survive",
      premise: request.premise,
      language: request.language!,
      tone: request.tone!,
      setting: request.setting || null,
      style: request.style!,
      audience: request.audience!,
      status: "GENERATING",
    },
    select: { id: true },
  });

  try {
    const block = await generateStoryBlock({ request });
    const updated = await prisma.survivalStory.update({
      where: { id: story.id },
      data: {
        title: block.storyBible.title,
        storyBible: block.storyBible as unknown as Prisma.InputJsonValue,
        days: block.days as unknown as Prisma.InputJsonValue,
        shorts: [block.short] as unknown as Prisma.InputJsonValue,
        currentDay: 10,
        status: "IN_PROGRESS",
        provider: block.provider,
        model: block.model,
      },
    });
    return NextResponse.json({ ok: true, story: updated }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await prisma.survivalStory.update({ where: { id: story.id }, data: { status: "DRAFT" } }).catch(() => undefined);
    console.error("[api/survival/stories] first block failed:", error);
    return NextResponse.json(
      { ok: false, storyId: story.id, error: error instanceof Error ? error.message : "Story generation failed. You can retry." },
      { status: 503 },
    );
  }
}
