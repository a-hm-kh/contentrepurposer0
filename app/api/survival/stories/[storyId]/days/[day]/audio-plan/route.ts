import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import type { StoryDayScenePack } from "@/lib/ai/story-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ImageWithAnalysis = {
  id: string;
  localPath: string;
  uploadedAt: string;
  analysis: {
    visualDescription: string;
    audioDirection: string;
    sceneMatch: string;
    continuityChecks: string[];
  };
};

function splitNarration(text: string, count: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return Array.from({ length: count }, () => "");
  return Array.from({ length: count }, (_, index) => {
    const start = Math.floor(index * words.length / count);
    const end = Math.floor((index + 1) * words.length / count);
    return words.slice(start, end).join(" ");
  });
}

export async function POST(
  _req: Request,
  context: { params: Promise<{ storyId: string; day: string }> },
) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });

  const { storyId, day: dayParam } = await context.params;
  const day = Number(dayParam);
  if (!Number.isInteger(day) || day < 1 || day > 100) {
    return NextResponse.json({ ok: false, error: "Day must be between 1 and 100." }, { status: 400 });
  }

  const story = await prisma.survivalStory.findFirst({ where: { id: storyId, userId } });
  if (!story) return NextResponse.json({ ok: false, error: "Story not found." }, { status: 404 });

  const packs = (story.scenePacks && typeof story.scenePacks === "object" && !Array.isArray(story.scenePacks)
    ? story.scenePacks : {}) as unknown as Record<string, StoryDayScenePack & { audioPlan?: unknown }>;
  const pack = packs[String(day)] as (StoryDayScenePack & { audioPlan?: unknown }) | undefined;
  if (!pack || pack.scenes.length !== 5) {
    return NextResponse.json({ ok: false, error: "Generate all five storyboard scenes first." }, { status: 409 });
  }

  const incomplete = pack.scenes.filter((scene) => {
    const images = (scene as typeof scene & { images?: ImageWithAnalysis[] }).images || [];
    return images.length < 2;
  });
  if (incomplete.length) {
    return NextResponse.json({
      ok: false,
      error: "Every scene needs at least two uploaded and analyzed images.",
      incompleteScenes: incomplete.map((scene) => scene.scene),
    }, { status: 409 });
  }

  const scenes = pack.scenes.map((scene) => {
    const images = ((scene as typeof scene & { images?: ImageWithAnalysis[] }).images || [])
      .slice().sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
    const narrationSegments = splitNarration(scene.narrationExcerpt, images.length);
    return {
      scene: scene.scene,
      purpose: scene.purpose,
      imageSegments: images.map((image, index) => ({
        imageId: image.id,
        localPath: image.localPath,
        narration: narrationSegments[index],
        visualDescription: image.analysis.visualDescription,
        audioDirection: image.analysis.audioDirection,
        sceneMatch: image.analysis.sceneMatch,
        continuityChecks: image.analysis.continuityChecks,
        suggestedDurationSeconds: 4,
      })),
    };
  });

  const audioPlan = {
    day,
    status: "READY_FOR_LOCAL_TTS",
    createdAt: new Date().toISOString(),
    scenes,
  };
  const nextPack = { ...pack, audioPlan };
  await prisma.survivalStory.update({
    where: { id: story.id },
    data: {
      scenePacks: { ...packs, [String(day)]: nextPack } as unknown as Prisma.InputJsonValue,
    },
  });

  return NextResponse.json({ ok: true, audioPlan }, { headers: { "Cache-Control": "no-store" } });
}
