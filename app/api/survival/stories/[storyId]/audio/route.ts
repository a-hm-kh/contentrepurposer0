import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import type { StoryDay, StoryEpisode } from "@/lib/ai/story-engine";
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
    return NextResponse.json({ ok: false, error: "Too many audio requests. Try again shortly." }, {
      status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401 });

  const { storyId } = await context.params;
  const story = await prisma.survivalStory.findFirst({ where: { id: storyId, userId } });
  if (!story) return NextResponse.json({ ok: false, error: "Story not found." }, { status: 404 });

  let body: { type?: unknown; number?: unknown };
  try { body = await req.json(); }
  catch { return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 }); }

  const type = body.type === "short" ? "short" : body.type === "day" ? "day" : "";
  const number = Number(body.number);
  if (!type || !Number.isInteger(number) || number < 1 || number > 100) {
    return NextResponse.json({ ok: false, error: "Choose a valid day or Short number." }, { status: 400 });
  }

  let text = "";
  let filename = "";
  if (type === "day") {
    const days = story.days as unknown as StoryDay[];
    const day = days.find((entry) => entry.day === number);
    if (!day) return NextResponse.json({ ok: false, error: "That day has not been generated yet." }, { status: 404 });
    text = day.narration;
    filename = "auto-survival-day-" + number + ".mp3";
  } else {
    if (number > 10) return NextResponse.json({ ok: false, error: "Short number must be between 1 and 10." }, { status: 400 });
    const shorts = story.shorts as unknown as StoryEpisode[];
    const short = shorts.find((entry) => entry.episode === number);
    if (!short) return NextResponse.json({ ok: false, error: "That Short has not been generated yet." }, { status: 404 });
    text = [short.hook, short.narration, short.cliffhanger].filter(Boolean).join("\n\n");
    filename = "auto-survival-short-" + number + ".mp3";
  }
  if (text.length > 4_000) {
    return NextResponse.json({ ok: false, error: "This narration is too long for one audio file. Export it in smaller parts." }, { status: 413 });
  }

  try {
    let audio: ArrayBuffer;
    const openAiKey = process.env.OPENAI_API_KEY?.trim();
    const elevenLabsKey = process.env.ELEVENLABS_API_KEY?.trim();
    if (openAiKey) {
      const response = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: "Bearer " + openAiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
          voice: process.env.OPENAI_TTS_VOICE || "alloy",
          input: text,
          instructions: "Narrate as a natural, cinematic survival documentary. Clear diction, controlled suspense, no exaggerated acting.",
          response_format: "mp3",
        }),
        signal: AbortSignal.timeout(55_000),
        cache: "no-store",
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 300);
        throw new Error("OpenAI speech generation failed (HTTP " + response.status + "): " + detail);
      }
      audio = await response.arrayBuffer();
    } else if (elevenLabsKey) {
      const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim();
      if (!voiceId) throw new Error("Set ELEVENLABS_VOICE_ID to use ElevenLabs.");
      const response = await fetch("https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(voiceId), {
        method: "POST",
        headers: { "xi-api-key": elevenLabsKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: { stability: 0.48, similarity_boost: 0.78, style: 0.25, use_speaker_boost: true },
        }),
        signal: AbortSignal.timeout(55_000),
        cache: "no-store",
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 300);
        throw new Error("ElevenLabs speech generation failed (HTTP " + response.status + "): " + detail);
      }
      audio = await response.arrayBuffer();
    } else {
      return NextResponse.json({
        ok: false,
        error: "Audio provider is not configured. Add OPENAI_API_KEY or both ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID to the deployment environment.",
      }, { status: 503 });
    }

    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[api/survival/audio] speech generation failed:", error);
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "Speech generation failed.",
    }, { status: 502 });
  }
}
