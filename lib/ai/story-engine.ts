/**
 * Auto Survival — 100-day story engine.
 *
 * Generates a serialized survival story in ten consecutive blocks. Each block
 * contains ten daily entries and one self-contained Short recap. The complete
 * long-form script is assembled from the same canonical daily entries, so the
 * long video and Shorts cannot drift into separate versions of the story.
 */

import {
  runGeminiText,
  runGroqText,
  runOpenAiText,
  isConfigured,
} from "@/lib/ai/providers";
import type { ProviderName } from "@/lib/types";

export interface StoryRequest {
  premise: string;
  language?: string;
  tone?: string;
  setting?: string;
  style?: string;
  audience?: string;
}

export interface StoryBible {
  title: string;
  premise: string;
  setting: string;
  survivalRules: string[];
  characters: Array<{
    name: string;
    description: string;
    skills: string[];
    condition: string;
    relationships: string;
  }>;
  startingResources: Record<string, string>;
  fixedFacts: string[];
}

export interface StoryDay {
  day: number;
  title: string;
  narration: string;
  events: string[];
  resources: Record<string, string>;
  injuriesAndHealth: string[];
  continuityNotes: string[];
  visualPrompt: string;
}

export interface StoryEpisode {
  episode: number;
  startDay: number;
  endDay: number;
  title: string;
  hook: string;
  narration: string;
  cliffhanger: string;
}

export interface StoryGenerationResult {
  storyBible: StoryBible;
  days: StoryDay[];
  shorts: StoryEpisode[];
  longVideo: {
    title: string;
    description: string;
    narration: string;
  };
  provider: ProviderName;
  model: string;
  generatedAt: string;
}

type TextRunner = (
  messages: { role: "system" | "user"; content: string }[],
  jsonMode?: boolean,
) => Promise<{ raw: string; model: string }>;

const PROVIDERS: { name: ProviderName; run: TextRunner }[] = [
  { name: "groq", run: runGroqText },
  { name: "gemini", run: runGeminiText },
  { name: "openai", run: runOpenAiText },
];

const BATCH_SIZE = 10;
const TOTAL_DAYS = 100;
const MAX_PREMISE_LENGTH = 8_000;

function clean(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((item) => String(item ?? "").trim()).filter(Boolean)
    : [];
}

function recordOfStrings(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      String(item ?? "").trim(),
    ]),
  );
}

function parseJson(raw: string): Record<string, unknown> {
  const text = raw.trim().replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      const parsed: unknown = JSON.parse(text.slice(start, end + 1));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    }
  }
  throw new Error("The story model returned invalid JSON.");
}

async function generateJson(
  system: string,
  user: string,
): Promise<{ data: Record<string, unknown>; provider: ProviderName; model: string }> {
  const configured = PROVIDERS.filter((provider) => isConfigured(provider.name));
  if (configured.length === 0) {
    throw new Error("No AI provider is configured. Add a Groq, Gemini, or OpenAI API key.");
  }

  const failures: string[] = [];
  for (const provider of configured) {
    try {
      const result = await provider.run(
        [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        true,
      );
      return { data: parseJson(result.raw), provider: provider.name, model: result.model };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${provider.name}: ${message}`);
      console.warn(`[story-engine] ${provider.name} failed; trying next provider: ${message}`);
    }
  }

  throw new Error(`All configured story providers failed. ${failures.join(" | ")}`);
}

function normalizeBible(value: unknown, request: StoryRequest): StoryBible {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const characters = Array.isArray(raw.characters) ? raw.characters : [];
  return {
    title: clean(raw.title, "100 Days to Survive"),
    premise: clean(raw.premise, request.premise),
    setting: clean(raw.setting, request.setting ?? "As specified in the premise"),
    survivalRules: stringArray(raw.survivalRules),
    characters: characters.map((entry) => {
      const character = (entry ?? {}) as Record<string, unknown>;
      return {
        name: clean(character.name, "Unknown"),
        description: clean(character.description),
        skills: stringArray(character.skills),
        condition: clean(character.condition, "Uninjured"),
        relationships: clean(character.relationships),
      };
    }),
    startingResources: recordOfStrings(raw.startingResources),
    fixedFacts: stringArray(raw.fixedFacts),
  };
}

function normalizeDay(value: unknown, expectedDay: number): StoryDay {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const day = Number(raw.day);
  if (day !== expectedDay) {
    throw new Error(`Continuity validation failed: expected day ${expectedDay}, received ${String(raw.day)}.`);
  }
  const narration = clean(raw.narration);
  if (narration.length < 40) {
    throw new Error(`Day ${expectedDay} has too little narration to form a meaningful story.`);
  }
  return {
    day,
    title: clean(raw.title, `Day ${day}`),
    narration,
    events: stringArray(raw.events),
    resources: recordOfStrings(raw.resources),
    injuriesAndHealth: stringArray(raw.injuriesAndHealth),
    continuityNotes: stringArray(raw.continuityNotes),
    visualPrompt: clean(raw.visualPrompt),
  };
}

function normalizeEpisode(value: unknown, episode: number): StoryEpisode {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const startDay = (episode - 1) * BATCH_SIZE + 1;
  const endDay = episode * BATCH_SIZE;
  const narration = clean(raw.narration);
  if (narration.length < 100) {
    throw new Error(`Short ${episode} is too short to tell days ${startDay}–${endDay} coherently.`);
  }
  return {
    episode,
    startDay,
    endDay,
    title: clean(raw.title, `Days ${startDay}–${endDay}`),
    hook: clean(raw.hook),
    narration,
    cliffhanger: clean(raw.cliffhanger),
  };
}

function continuitySnapshot(days: StoryDay[]): string {
  const recent = days.slice(-10);
  return JSON.stringify(
    recent.map((day) => ({
      day: day.day,
      events: day.events,
      resources: day.resources,
      injuriesAndHealth: day.injuriesAndHealth,
      continuityNotes: day.continuityNotes,
    })),
    null,
    2,
  );
}


export interface StoryBlockInput {
  request: StoryRequest;
  storyBible?: StoryBible | null;
  previousDays?: StoryDay[];
}

export interface StoryBlockResult {
  storyBible: StoryBible;
  days: StoryDay[];
  short: StoryEpisode;
  episode: number;
  provider: ProviderName;
  model: string;
}

export async function generateStoryBlock(input: StoryBlockInput): Promise<StoryBlockResult> {
  const premise = clean(input.request.premise);
  if (premise.length < 20 || premise.length > MAX_PREMISE_LENGTH) {
    throw new Error("The scenario must be between 20 and 8,000 characters.");
  }
  const request: StoryRequest = {
    ...input.request,
    premise,
    language: clean(input.request.language, "English"),
    tone: clean(input.request.tone, "cinematic, suspenseful, realistic"),
    setting: clean(input.request.setting),
    style: clean(input.request.style, "grounded cinematic survival story"),
    audience: clean(input.request.audience, "general YouTube audience"),
  };
  const previousDays = input.previousDays ?? [];
  const episode = Math.floor(previousDays.length / BATCH_SIZE) + 1;
  const startDay = previousDays.length + 1;
  const endDay = startDay + BATCH_SIZE - 1;
  if (episode > 10 || previousDays.length % BATCH_SIZE !== 0) {
    throw new Error("A story block can only start after 0, 10, 20…90 completed days.");
  }
  const firstBatch = episode === 1;
  if (!firstBatch && !input.storyBible) {
    throw new Error("The story bible is required to continue an existing story.");
  }

  const system = [
    "You are the continuity writer for the YouTube channel Auto Survival.",
    "Create realistic, tense, cause-and-effect survival fiction. Return ONLY valid JSON.",
    firstBatch ? 'Include "storyBible" and "days".' : 'Include "days" only.',
    "Include exactly 10 days numbered " + startDay + " through " + endDay + ".",
    "Every day must contain day, title, narration (at least 40 characters), events (string array), resources (object of current quantities/status), injuriesAndHealth (array), continuityNotes (array), visualPrompt.",
    'Also include "short" with title, hook, narration (at least 100 characters), cliffhanger. It must recap all ten days as one coherent mini-story.',
    "Continuity rules: respect every established fact; time, geography, weather, character locations, injuries, fatigue, supplies, food, water, tools and relationships change logically. Resources only change through explained events. Injuries need plausible treatment and recovery. Characters cannot know undiscovered facts. Each day advances the story. No convenient coincidences or unexplained rescues. Preserve characters.",
    "Use language " + request.language + ", tone " + request.tone + ", visual style " + request.style + ", audience " + request.audience + ". Spoken-video narration, no stage directions. End the block with a meaningful development.",
  ].join("\n");

  const state = firstBatch
    ? "PREMISE: " + premise + "\nSETTING: " + (request.setting || "Choose a plausible specific setting.")
    : "Continue the SAME story. Do not restart or repeat earlier days.\nSTORY BIBLE:\n" +
      JSON.stringify(input.storyBible) + "\nPREVIOUS CANONICAL DAYS:\n" +
      continuitySnapshot(previousDays) + "\nPREMISE: " + premise;

  const generated = await generateJson(system, state);
  const bible = firstBatch ? normalizeBible(generated.data.storyBible, request) : input.storyBible!;
  const rawDays = Array.isArray(generated.data.days) ? generated.data.days : [];
  if (rawDays.length !== BATCH_SIZE) {
    throw new Error("The model returned " + rawDays.length + " days; exactly 10 are required.");
  }
  const days = rawDays.map((day, index) => normalizeDay(day, startDay + index));
  const short = normalizeEpisode(generated.data.short, episode);
  return { storyBible: bible, days, short, episode, provider: generated.provider, model: generated.model };
}


export interface StoryScene {
  scene: number;
  purpose: string;
  narrationExcerpt: string;
  visualPrompt: string;
  camera: string;
  continuityAnchor: string;
}

export interface StoryDayScenePack {
  day: number;
  scenes: StoryScene[];
  generatedAt: string;
  provider: ProviderName;
  model: string;
}

export async function generateDayScenePack(input: {
  storyBible: StoryBible;
  day: StoryDay;
  style: string;
  language: string;
}): Promise<StoryDayScenePack> {
  const system = [
    "You are a film storyboard artist for a realistic survival-story YouTube channel.",
    "Return only valid JSON with a scenes array containing exactly 5 scenes.",
    "Each scene must contain: scene (1, 2, 3, 4, or 5), purpose, narrationExcerpt, visualPrompt, camera, continuityAnchor.",
    "The five scenes must cover the day's opening, resource search, key action, complication, and consequence in chronological order.",
    "Keep the exact same character identities, clothing, hair, age appearance, injuries, carried objects, weather, location and time progression.",
    "Never add characters or props that are not established. Do not depict impossible physics or supernatural elements.",
    "Write visual prompts in English for broad image-model compatibility, but narrationExcerpt in the requested language.",
    "No text, captions, logos, watermarks or UI in the image. Visual style: " + input.style,
  ].join("\n");
  const user = "STORY BIBLE:\n" + JSON.stringify(input.storyBible) +
    "\nCANONICAL DAY:\n" + JSON.stringify(input.day) +
    "\nNarration language: " + input.language +
    "\nCreate exactly five visually distinct but continuity-consistent cinematic scenes. Each scene is a distinct beat in the day and must be visually filmable.";
  const generated = await generateJson(system, user);
  const rawScenes = Array.isArray(generated.data.scenes) ? generated.data.scenes : [];
  if (rawScenes.length !== 5) throw new Error("The storyboard model must return exactly five scenes.");
  const scenes = rawScenes.map((value, index) => {
    const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    const visualPrompt = clean(raw.visualPrompt);
    if (visualPrompt.length < 30) throw new Error("A scene visual prompt is incomplete.");
    return {
      scene: index + 1,
      purpose: clean(raw.purpose, ["Opening", "Resource search", "Key action", "Complication", "Consequence"][index]),
      narrationExcerpt: clean(raw.narrationExcerpt),
      visualPrompt,
      camera: clean(raw.camera, "Cinematic medium shot"),
      continuityAnchor: clean(raw.continuityAnchor),
    };
  });
  return {
    day: input.day.day,
    scenes,
    generatedAt: new Date().toISOString(),
    provider: generated.provider,
    model: generated.model,
  };
}

/**
 * Produces exactly 100 daily story entries and ten Shorts recaps.
 * The daily entries are the source of truth; the long video is compiled from
 * those entries rather than generated independently.
 */
export async function generateHundredDayStory(
  input: StoryRequest,
): Promise<StoryGenerationResult> {
  const premise = clean(input.premise);
  if (premise.length < 20) {
    throw new Error("Describe the survival scenario in at least 20 characters.");
  }
  if (premise.length > MAX_PREMISE_LENGTH) {
    throw new Error(`The scenario must be ${MAX_PREMISE_LENGTH.toLocaleString()} characters or fewer.`);
  }

  const request: StoryRequest = {
    premise,
    language: clean(input.language, "English"),
    tone: clean(input.tone, "cinematic, suspenseful, realistic"),
    setting: clean(input.setting),
    style: clean(input.style, "grounded cinematic survival story"),
    audience: clean(input.audience, "general YouTube audience"),
  };

  const days: StoryDay[] = [];
  const shorts: StoryEpisode[] = [];
  let bible: StoryBible | null = null;
  let lastProvider: ProviderName = "groq";
  let lastModel = "";

  for (let batch = 0; batch < TOTAL_DAYS / BATCH_SIZE; batch++) {
    const startDay = batch * BATCH_SIZE + 1;
    const endDay = startDay + BATCH_SIZE - 1;
    const firstBatch = batch === 0;

    const system = `You are the continuity writer and survival-scenario architect for the YouTube channel Auto Survival.
Create realistic, tense, cause-and-effect survival fiction. Never use supernatural events unless the premise explicitly requires them.

OUTPUT CONTRACT:
Return ONLY valid JSON. No markdown fences or commentary.
For the first batch, include "storyBible" and "days". For later batches, include "days" only.
"days" must contain exactly 10 objects, numbered consecutively from ${startDay} through ${endDay}.
Every day object must contain: day (number), title, narration, events (array of strings), resources (object mapping resource to current quantity/status), injuriesAndHealth (array), continuityNotes (array), visualPrompt.
Also include "short" with title, hook, narration, cliffhanger. The Short narration must recap the entire ten-day block as one coherent mini-story, not a list of disconnected summaries.

STORY RULES:
- Respect the story bible and every previously established fact.
- Time, geography, weather, character location, injuries, fatigue, supplies, ammunition, food, water, tools and relationships must change logically.
- Resources can only be gained, spent, lost or replenished through an explained event. Never silently reset inventory.
- Injuries do not disappear without plausible treatment and recovery time.
- Characters cannot know information they have not discovered.
- Each day must advance the story with a concrete event, decision, consequence or discovery.
- Keep events plausible for the stated setting and survival conditions. Avoid convenient coincidences and unexplained rescues.
- Preserve character names, descriptions and personalities. Do not introduce major characters without a reason.
- Keep the language consistent with the requested language: ${request.language}.
- Tone: ${request.tone}. Visual style: ${request.style}. Audience: ${request.audience}.
- Write narration in spoken-video style, vivid and clear, without stage directions.
- End each ten-day block with a meaningful development that can lead into the next block.
- The visualPrompt for each day must describe a filmable scene and preserve character appearance.`;

    const state = firstBatch
      ? `Create the story bible and days ${startDay}–${endDay}.
PREMISE: ${request.premise}
SETTING: ${request.setting || "Choose a specific, plausible setting consistent with the premise."}
`
      : `Continue the SAME story with days ${startDay}–${endDay}. Do not restart or summarize earlier days.
STORY BIBLE:
${JSON.stringify(bible)}
PREVIOUS CANONICAL DAYS (latest continuity state):
${continuitySnapshot(days)}
PREMISE: ${request.premise}
`;

    const generated = await generateJson(system, state);
    lastProvider = generated.provider;
    lastModel = generated.model;

    if (firstBatch) {
      bible = normalizeBible(generated.data.storyBible, request);
    }
    const rawDays = Array.isArray(generated.data.days) ? generated.data.days : [];
    if (rawDays.length !== BATCH_SIZE) {
      throw new Error(`The model returned ${rawDays.length} days for block ${batch + 1}; exactly 10 are required.`);
    }

    const batchDays = rawDays.map((day, index) =>
      normalizeDay(day, startDay + index),
    );
    days.push(...batchDays);

    const short = normalizeEpisode(generated.data.short, batch + 1);
    shorts.push(short);
  }

  if (!bible || days.length !== TOTAL_DAYS || shorts.length !== 10) {
    throw new Error("The generated story did not pass the 100-day completeness check.");
  }

  const longNarration = days
    .map((day) => `Day ${day.day}: ${day.title}\n${day.narration}`)
    .join("\n\n");

  return {
    storyBible: bible,
    days,
    shorts,
    longVideo: {
      title: `${bible.title} — 100 Days to Survive`,
      description: `The complete survival story, told day by day from Day 1 to Day 100.\n\n${bible.premise}`,
      narration: longNarration,
    },
    provider: lastProvider,
    model: lastModel,
    generatedAt: new Date().toISOString(),
  };
}
