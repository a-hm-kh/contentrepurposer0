import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import type { StoryDayScenePack } from "@/lib/ai/story-engine";
import { checkRateLimit, clientKeyFrom } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

type AnalyzedImage = {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
  localPath: string;
  analysis: {
    visualDescription: string;
    sceneMatch: string;
    continuityChecks: string[];
    audioDirection: string;
  };
};

async function analyzeImage(input: {
  apiKey: string;
  mimeType: string;
  bytes: Buffer;
  scenePrompt: string;
  narration: string;
  continuity: string;
}) {
  const model = process.env.GEMINI_VISION_MODEL?.trim() || "gemini-2.5-flash";
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) + ":generateContent";
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": input.apiKey },
    body: JSON.stringify({
      contents: [{
        role: "user",
        parts: [
          { text: [
            "Analyze this uploaded storyboard image for the Auto Survival video.",
            "Return ONLY JSON with: visualDescription (what is visibly present, no assumptions),",
            "sceneMatch (how closely it depicts the intended scene), continuityChecks (array of visible continuity facts or mismatches),",
            "audioDirection (specific narration emphasis and suitable environmental sound direction for THIS image).",
            "Do not invent events not visible in the image. Treat the written scene and narration as context, not proof.",
            "INTENDED SCENE: " + input.scenePrompt,
            "NARRATION CONTEXT: " + input.narration,
            "CONTINUITY ANCHOR: " + input.continuity,
          ].join("\n") },
          { inlineData: { mimeType: input.mimeType, data: input.bytes.toString("base64") } },
        ],
      }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 1200 },
    }),
    signal: AbortSignal.timeout(50_000),
    cache: "no-store",
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 350);
    throw new Error("Gemini image analysis failed (HTTP " + response.status + "): " + detail);
  }
  const payload = await response.json() as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const raw = payload.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
  if (!raw) throw new Error("Gemini returned no image analysis.");
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  return {
    visualDescription: typeof parsed.visualDescription === "string" ? parsed.visualDescription : "",
    sceneMatch: typeof parsed.sceneMatch === "string" ? parsed.sceneMatch : "",
    continuityChecks: Array.isArray(parsed.continuityChecks) ? parsed.continuityChecks.map(String) : [],
    audioDirection: typeof parsed.audioDirection === "string" ? parsed.audioDirection : "",
  };
}

export async function POST(
  req: Request,
  context: { params: Promise<{ storyId: string; day: string; scene: string }> },
) {
  const limit = checkRateLimit(clientKeyFrom(req.headers));
  if (!limit.ok) {
    return NextResponse.json({ ok: false, error: "Too many uploads. Try again shortly." }, {
      status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });

  const { storyId, day: dayParam, scene: sceneParam } = await context.params;
  const day = Number(dayParam);
  const sceneNumber = Number(sceneParam);
  if (!Number.isInteger(day) || day < 1 || day > 100 || !Number.isInteger(sceneNumber) || sceneNumber < 1 || sceneNumber > 5) {
    return NextResponse.json({ ok: false, error: "Invalid day or scene number." }, { status: 400 });
  }

  if (process.env.AUTO_SURVIVAL_LOCAL_MEDIA !== "true") {
    return NextResponse.json({ ok: false, error: "Local media storage is disabled. Set AUTO_SURVIVAL_LOCAL_MEDIA=true when running the studio on your own computer." }, { status: 503 });
  }

  const story = await prisma.survivalStory.findFirst({ where: { id: storyId, userId } });
  if (!story) return NextResponse.json({ ok: false, error: "Story not found." }, { status: 404 });
  if (day > story.currentDay) return NextResponse.json({ ok: false, error: "Generate this story day first." }, { status: 409 });

  const packs = (story.scenePacks && typeof story.scenePacks === "object" && !Array.isArray(story.scenePacks)
    ? story.scenePacks : {}) as unknown as Record<string, StoryDayScenePack>;
  const pack = packs[String(day)];
  const scene = pack?.scenes?.find((item) => item.scene === sceneNumber);
  if (!scene) return NextResponse.json({ ok: false, error: "Generate this day's storyboard first." }, { status: 409 });

  let form: FormData;
  try { form = await req.formData(); }
  catch { return NextResponse.json({ ok: false, error: "Expected multipart image upload." }, { status: 400 }); }
  const file = form.get("image");
  if (!(file instanceof File)) return NextResponse.json({ ok: false, error: "Choose an image file." }, { status: 400 });
  if (!ALLOWED_TYPES.has(file.type)) return NextResponse.json({ ok: false, error: "Only PNG, JPEG and WebP images are supported." }, { status: 415 });
  if (file.size < 1 || file.size > MAX_IMAGE_BYTES) return NextResponse.json({ ok: false, error: "Image must be smaller than 10 MB." }, { status: 413 });

  if (process.env.AUTO_SURVIVAL_ENABLE_GEMINI_VISION !== "true") {
    return NextResponse.json({ ok: false, error: "Image understanding is disabled by default. Enable AUTO_SURVIVAL_ENABLE_GEMINI_VISION only after checking your Gemini API free-tier quota and billing settings." }, { status: 503 });
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();
  if (!apiKey) return NextResponse.json({ ok: false, error: "Set GEMINI_API_KEY locally to enable image understanding. No paid image-generation API is used." }, { status: 503 });

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const analysis = await analyzeImage({
      apiKey,
      mimeType: file.type,
      bytes,
      scenePrompt: scene.visualPrompt,
      narration: scene.narrationExcerpt,
      continuity: scene.continuityAnchor,
    });

    const id = randomUUID();
    const extension = file.type === "image/jpeg" ? ".jpg" : file.type === "image/webp" ? ".webp" : ".png";
    const filename = "day-" + day + "-scene-" + sceneNumber + "-" + id + extension;
    const relativeDirectory = path.join("data", "auto-survival", story.id, "day-" + day, "scene-" + sceneNumber);
    const absoluteDirectory = path.join(process.cwd(), relativeDirectory);
    await mkdir(absoluteDirectory, { recursive: true });
    const relativePath = path.join(relativeDirectory, filename);
    await writeFile(path.join(absoluteDirectory, filename), bytes, { flag: "wx" });

    const image: AnalyzedImage = {
      id,
      filename: file.name.slice(0, 180),
      mimeType: file.type,
      size: file.size,
      uploadedAt: new Date().toISOString(),
      localPath: relativePath.replace(/\\/g, "/"),
      analysis,
    };
    const nextPack = {
      ...pack,
      scenes: pack.scenes.map((entry) => entry.scene === sceneNumber
        ? { ...entry, images: [...(((entry as typeof entry & { images?: AnalyzedImage[] }).images) || []), image] }
        : entry),
    };
    await prisma.survivalStory.update({
      where: { id: story.id },
      data: { scenePacks: { ...packs, [String(day)]: nextPack } as unknown as Prisma.InputJsonValue },
    });

    return NextResponse.json({ ok: true, image }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/survival/images] upload or analysis failed:", error);
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "Image analysis failed.",
    }, { status: 502 });
  }
}
