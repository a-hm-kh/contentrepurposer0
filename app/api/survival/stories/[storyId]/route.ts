import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import type { StoryDay } from "@/lib/ai/story-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ storyId: string }> },
) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Sign in to view this story." }, { status: 401 });

  const { storyId } = await context.params;
  const story = await prisma.survivalStory.findFirst({ where: { id: storyId, userId } });
  if (!story) return NextResponse.json({ ok: false, error: "Story not found." }, { status: 404 });

  const days = story.days as unknown as StoryDay[];
  const narration = days.map((day) => "Day " + day.day + ": " + day.title + "\n" + day.narration).join("\n\n");
  return NextResponse.json({
    ok: true,
    story,
    longVideo: {
      title: story.title + " — 100 Days to Survive",
      description: "The complete survival story, told day by day.\n\n" + story.premise,
      narration,
      complete: story.currentDay === 100,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
