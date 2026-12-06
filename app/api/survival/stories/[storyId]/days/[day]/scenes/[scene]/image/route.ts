import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import type { StoryDayScenePack } from "@/lib/ai/story-engine";
import { checkRateLimit, clientKeyFrom } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(
  req: Request,
  context: { params: Promise<{ storyId: string; day: string; scene: string }> },
) {
  const limit = checkRateLimit(clientKeyFrom(req.headers));
  if (!limit.ok) {
    return NextResponse.json({ ok: false, error: "Too many image requests. Try again shortly." }, {
      status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });

  const { storyId, day: dayParam, scene: sceneParam } = await context.params;
  const day = Number(dayParam);
  const sceneNumber = Number(sceneParam);
  if (!Number.isInteger(day) || day < 1 || day > 100 || !Number.isInteger(sceneNumber) || sceneNumber < 1 || sceneNumber > 3) {
    return NextResponse.json({ ok: false, error: "Invalid day or scene number." }, { status: 400 });
  }

  const story = await prisma.survivalStory.findFirst({ where: { id: storyId, userId } });
  if (!story) return NextResponse.json({ ok: false, error: "Story not found." }, { status: 404 });
  if (day > story.currentDay) return NextResponse.json({ ok: false, error: "Generate this story day first." }, { status: 409 });

  const packs = story.scenePacks as unknown as Record<string, StoryDayScenePack>;
  const pack = packs?.[String(day)];
  const scene = pack?.scenes?.find((item) => item.scene === sceneNumber);
  if (!scene) return NextResponse.json({ ok: false, error: "Generate the storyboard prompts for this day first." }, { status: 409 });

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return NextResponse.json({ ok: false, error: "Image generation requires OPENAI_API_KEY in the deployment environment." }, { status: 503 });

  try {
    const prompt = scene.visualPrompt +
      "\n\nContinuity and production requirements: grounded photorealistic cinematic survival film still; " +
      "vertical 9:16 composition; realistic anatomy, natural lighting, believable weather and physical materials; " +
      "match the established characters and props exactly. No text, captions, logos, watermarks, borders or collage.";
    const response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-1",
        prompt,
        size: "1024x1536",
        quality: "medium",
        output_format: "png",
        n: 1,
      }),
      signal: AbortSignal.timeout(55_000),
      cache: "no-store",
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 400);
      return NextResponse.json({ ok: false, error: "Image provider error (HTTP " + response.status + "): " + detail }, { status: 502 });
    }
    const result = await response.json() as { data?: { b64_json?: string }[] };
    const encoded = result.data?.[0]?.b64_json;
    if (!encoded) return NextResponse.json({ ok: false, error: "The image provider returned no image." }, { status: 502 });
    const bytes = Buffer.from(encoded, "base64");
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": 'attachment; filename="auto-survival-day-' + day + '-scene-' + sceneNumber + '.png"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[api/survival/images] image generation failed:", error);
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "Image generation failed.",
    }, { status: 502 });
  }
}
