"use client";

import { useCallback, useEffect, useState } from "react";
import { SceneImageUploader, type SceneImageRecord } from "@/components/survival/SceneImageUploader";

interface StorySummary {
  id: string;
  title: string;
  premise: string;
  status: "DRAFT" | "GENERATING" | "IN_PROGRESS" | "COMPLETED";
  currentDay: number;
  createdAt: string;
  updatedAt: string;
}

interface StoryDay {
  day: number;
  title: string;
  narration: string;
  events: string[];
  resources: Record<string, string>;
  injuriesAndHealth: string[];
  continuityNotes: string[];
  visualPrompt: string;
}

interface StoryScene {
  scene: number;
  purpose: string;
  narrationExcerpt: string;
  visualPrompt: string;
  camera: string;
  continuityAnchor: string;
  images?: SceneImageRecord[];
}

interface StoryScenePack {
  day: number;
  scenes: StoryScene[];
  audioPlan?: { status: string; createdAt: string };
}

interface StoryShort {
  episode: number;
  startDay: number;
  endDay: number;
  title: string;
  hook: string;
  narration: string;
  cliffhanger: string;
}

interface StoryDetail extends StorySummary {
  language: string;
  storyBible: {
    title: string;
    premise: string;
    setting: string;
    characters: { name: string; description: string; condition: string }[];
    survivalRules: string[];
  } | null;
  days: StoryDay[];
  shorts: StoryShort[];
  scenePacks: Record<string, StoryScenePack>;
}

interface ApiError {
  ok: false;
  error?: string;
}

function statusLabel(status: StorySummary["status"]): string {
  if (status === "COMPLETED") return "Completed";
  if (status === "GENERATING") return "Generating";
  if (status === "DRAFT") return "Draft · retry available";
  return "In progress";
}

export function SurvivalStudio() {
  const [stories, setStories] = useState<StorySummary[]>([]);
  const [selected, setSelected] = useState<StoryDetail | null>(null);
  const [premise, setPremise] = useState("");
  const [language, setLanguage] = useState("English");
  const [tone, setTone] = useState("cinematic, suspenseful, realistic");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const loadStories = useCallback(async () => {
    try {
      const response = await fetch("/api/survival/stories", { cache: "no-store" });
      const payload = await response.json();
      if (response.ok && payload.ok) setStories(payload.stories as StorySummary[]);
    } catch {
      setMessage("Could not load your saved stories. Check your connection.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadStories(); }, [loadStories]);

  async function openStory(id: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/survival/stories/" + encodeURIComponent(id), { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error((payload as ApiError).error || "Could not open this story.");
      setSelected(payload.story as StoryDetail);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open this story.");
    } finally {
      setBusy(false);
    }
  }

  async function createStory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("Creating the story bible and first 10 days…");
    try {
      const response = await fetch("/api/survival/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ premise, language, tone }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        if (payload.storyId) await loadStories();
        throw new Error((payload as ApiError).error || "Story generation failed.");
      }
      setSelected(payload.story as StoryDetail);
      setPremise("");
      await loadStories();
      setMessage("The first 10 days are saved. Continue whenever you're ready.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create the story.");
    } finally {
      setBusy(false);
    }
  }

  async function continueStory() {
    if (!selected) return;
    setBusy(true);
    setMessage("Generating and saving the next 10 days…");
    try {
      const response = await fetch("/api/survival/stories/" + encodeURIComponent(selected.id) + "/continue", { method: "POST" });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error((payload as ApiError).error || "Could not continue the story.");
      setSelected(payload.story as StoryDetail);
      await loadStories();
      setMessage(payload.story.currentDay === 100 ? "The 100-day story is complete." : "The next 10 days have been saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not continue the story.");
      await loadStories();
    } finally {
      setBusy(false);
    }
  }


  async function generateScenes(day: StoryDay) {
    if (!selected) return;
    setBusy(true);
    setMessage("Building three continuity-matched shots for Day " + day.day + "…");
    try {
      const response = await fetch(
        "/api/survival/stories/" + encodeURIComponent(selected.id) + "/days/" + day.day + "/scenes",
        { method: "POST" },
      );
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Storyboard generation failed.");
      setSelected({
        ...selected,
        scenePacks: { ...(selected.scenePacks || {}), [String(day.day)]: payload.scenePack as StoryScenePack },
      });
      setMessage("Three storyboard prompts saved for Day " + day.day + ".");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Storyboard generation failed.");
    } finally {
      setBusy(false);
    }
  }


  function downloadScenePrompt(day: number, scene: StoryScene) {
    const prompt = [
      "AUTO SURVIVAL — NANO BANANA IMAGE PROMPT",
      "Day " + day + " · Scene " + scene.scene + " · " + scene.purpose,
      "",
      "IMAGE 1 — WIDE ESTABLISHING FRAME:",
      scene.visualPrompt + " Use a wider establishing composition showing the character, immediate environment and spatial layout.",
      "",
      "IMAGE 2 — ALTERNATE ACTION FRAME:",
      scene.visualPrompt + " Use a distinct closer or alternate-angle frame capturing another instant of the same action. Preserve exact continuity; do not duplicate image 1.",
      "",
      "CONTINUITY ANCHOR:",
      scene.continuityAnchor,
      "",
      "CAMERA:",
      scene.camera,
      "",
      "NARRATION CONTEXT:",
      scene.narrationExcerpt,
      "",
      "Keep all established character appearances, clothing, injuries, props, weather and location details consistent with the previous images. Do not add text, captions, logos or watermarks.",
    ].join("\n");
    const blob = new Blob(["\\ufeff" + prompt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "auto-survival-day-" + day + "-shot-" + scene.scene + "-prompt.txt";
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage("Nano Banana prompt downloaded. Paste it into your free image model.");
  }

  function downloadAllScenePrompts() {
    if (!selected) return;
    const sections = Object.values(selected.scenePacks || {})
      .sort((a, b) => a.day - b.day)
      .flatMap((pack) => pack.scenes.map((scene) => [
        "DAY " + pack.day + " — SHOT " + scene.scene + " — " + scene.purpose,
        "IMAGE 1 — WIDE ESTABLISHING FRAME:",
        scene.visualPrompt + " Use a wider establishing composition showing the character, immediate environment and spatial layout.",
        "IMAGE 2 — ALTERNATE ACTION FRAME:",
        scene.visualPrompt + " Use a distinct closer or alternate-angle frame capturing another instant of the same action. Preserve exact continuity; do not duplicate image 1.",
        "CONTINUITY ANCHOR:",
        scene.continuityAnchor,
        "CAMERA:",
        scene.camera,
        "NARRATION:",
        scene.narrationExcerpt,
      ].join("\n")));
    if (!sections.length) {
      setMessage("Generate storyboard prompts for at least one day first.");
      return;
    }
    const blob = new Blob(["\\ufeffAUTO SURVIVAL — NANO BANANA PROMPT PACK\n\n" + sections.join("\n\n------------------------------\n\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "auto-survival-" + selected.id + "-nano-banana-prompts.txt";
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage("All generated scene prompts downloaded.");
  }

  function downloadLongScript() {
    if (!selected) return;
    const script = selected.days.map((day) => "DAY " + day.day + " — " + day.title + "\n\n" + day.narration).join("\n\n\n");
    const blob = new Blob(["\ufeff" + selected.title + "\n\n" + script], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "auto-survival-" + selected.id + "-long-script.txt";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <section className="surface p-5 sm:p-7">
        <div className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-neutral-400">Auto Survival</p>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-neutral-950">Create a 100-day survival story</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-500">
            Each story is built in ten saved chapters. Every chapter contains 10 connected days and one Short recap.
            The long-video script is compiled from those same 100 days. Generate five storyboard scenes per day. Each scene needs at least two Google Flow images before its audio and editing stage can proceed.
          </p>
          <p className="mt-2 text-xs leading-5 text-neutral-400">
            Zero-cost workflow: story and storyboard text use your configured free-tier text provider; images are generated manually with Nano Banana. No paid image or speech service is called here.
          </p>
        </div>
        <form onSubmit={createStory} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-neutral-800">Survival scenario</span>
            <textarea
              required minLength={20} maxLength={8000} rows={5}
              value={premise} onChange={(event) => setPremise(event.target.value)}
              placeholder="Example: A small group becomes stranded in a remote mountain region after a severe winter storm. They must find shelter, manage limited supplies and make difficult decisions over 100 days."
              className="field min-h-32 resize-y"
            />
            <span className="mt-1 block text-right text-xs text-neutral-400">{premise.length}/8,000</span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-neutral-800">Narration language</span>
              <select value={language} onChange={(event) => setLanguage(event.target.value)} className="field">
                <option>English</option><option>Arabic</option><option>German</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-neutral-800">Tone</span>
              <input value={tone} onChange={(event) => setTone(event.target.value)} maxLength={120} className="field" />
            </label>
          </div>
          <button type="submit" disabled={busy || premise.trim().length < 20} className="btn btn-primary btn-md">
            {busy ? "Please wait…" : "Create story · first 10 days"}
          </button>
        </form>
        {message && <p role="status" className="mt-4 rounded-xl bg-neutral-50 px-3 py-2.5 text-sm text-neutral-600">{message}</p>}
      </section>

      <section className="grid gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-neutral-950">Your stories</h2>
            <span className="text-xs text-neutral-400">{stories.length} saved</span>
          </div>
          {loading ? <p className="text-sm text-neutral-500">Loading stories…</p> :
            stories.length === 0 ? <p className="text-sm leading-6 text-neutral-500">Your generated stories will appear here and remain saved to your account.</p> :
            <div className="space-y-2">
              {stories.map((story) => (
                <button key={story.id} type="button" onClick={() => void openStory(story.id)}
                  className={"w-full rounded-xl border p-3 text-left transition " + (selected?.id === story.id ? "border-neutral-900 bg-neutral-50" : "border-neutral-100 hover:border-neutral-300")}>
                  <span className="block text-sm font-semibold text-neutral-900">{story.title}</span>
                  <span className="mt-1 block line-clamp-2 text-xs leading-5 text-neutral-500">{story.premise}</span>
                  <span className="mt-2 flex items-center justify-between text-[11px] text-neutral-400">
                    <span>{statusLabel(story.status)}</span><span>{story.currentDay}/100 days</span>
                  </span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-neutral-100">
                    <span className="block h-full rounded-full bg-neutral-900" style={{ width: story.currentDay + "%" }} />
                  </span>
                </button>
              ))}
            </div>}
        </div>

        <div className="surface min-w-0 p-5">
          {!selected ? (
            <div className="flex min-h-48 flex-col justify-center">
              <h2 className="text-sm font-semibold text-neutral-950">Story workspace</h2>
              <p className="mt-2 text-sm leading-6 text-neutral-500">Select a saved story to review its days, Shorts and continuity notes.</p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-lg font-semibold text-neutral-950">{selected.title}</h2>
                  <p className="mt-1 text-xs text-neutral-400">{selected.currentDay} of 100 days · {statusLabel(selected.status)}</p></div>
                <div className="flex gap-2">
                  <button type="button" onClick={downloadLongScript} disabled={!selected.days.length} className="btn btn-secondary btn-sm">Export long script</button>
                  <button type="button" onClick={downloadAllScenePrompts} disabled={!Object.keys(selected.scenePacks || {}).length} className="btn btn-secondary btn-sm">Export Nano Banana prompts</button>
                  {selected.currentDay < 100 && <button type="button" onClick={() => void continueStory()} disabled={busy || selected.status === "GENERATING"} className="btn btn-primary btn-sm">Generate next 10</button>}
                </div>
              </div>
              {selected.storyBible && <div className="rounded-xl bg-neutral-50 p-3.5">
                <p className="text-xs font-semibold text-neutral-700">Story bible · {selected.storyBible.setting}</p>
                <p className="mt-1 text-xs leading-5 text-neutral-500">{selected.storyBible.characters.map((character) => character.name + ": " + character.condition).join(" · ")}</p>
              </div>}
              <div>
                <h3 className="mb-2 text-sm font-semibold text-neutral-900">Shorts · {selected.shorts.length}/10</h3>
                <div className="space-y-2">
                  {selected.shorts.map((short) => <details key={short.episode} className="rounded-xl border border-neutral-100 p-3">
                    <summary className="cursor-pointer text-sm font-medium text-neutral-800">Short {short.episode}: {short.title} <span className="text-xs text-neutral-400">· Days {short.startDay}–{short.endDay}</span></summary>
                    <p className="mt-3 text-xs font-medium text-neutral-500">{short.hook}</p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-neutral-700">{short.narration}</p>
                    <p className="mt-2 text-xs text-neutral-500">Cliffhanger: {short.cliffhanger}</p>
                  </details>)}
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold text-neutral-900">Daily story · {selected.days.length} days</h3>
                <div className="max-h-[34rem] space-y-3 overflow-y-auto pr-1">
                  {selected.days.map((day) => <article key={day.day} className="rounded-xl border border-neutral-100 p-3">
                    <h4 className="text-xs font-semibold text-neutral-800">Day {day.day} — {day.title}</h4>\n                    <p className="mt-1 text-xs text-neutral-500">Visual readiness: {selected.scenePacks?.[String(day.day)]?.scenes.filter((scene) => (scene.images?.length || 0) >= 2).length || 0}/5 scenes complete · 10 images minimum</p>\n                    {selected.scenePacks?.[String(day.day)]?.audioPlan && <p className="mt-1 text-xs font-medium text-emerald-700">Image-aware audio plan prepared · ready for local TTS stage</p>}
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-neutral-600">{day.narration}</p>
                    {day.continuityNotes.length > 0 && <p className="mt-2 text-xs leading-5 text-neutral-400">Continuity: {day.continuityNotes.join(" · ")}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={() => void generateScenes(day)} disabled={busy} className="btn btn-secondary btn-sm">
                        {selected.scenePacks?.[String(day.day)] ? "Regenerate storyboard" : "Generate 5 scene prompts"}
                      </button>
                    </div>
                    {selected.scenePacks?.[String(day.day)] && <div className="mt-3 space-y-2 rounded-lg bg-neutral-50 p-3">
                      <p className="text-xs font-semibold text-neutral-700">Storyboard · 5 scenes</p>
                      {selected.scenePacks[String(day.day)].scenes.map((scene) => <div key={scene.scene}>
                        <p className="text-xs font-medium text-neutral-600">Shot {scene.scene} · {scene.purpose} · {scene.camera}</p>
                        <p className="mt-1 text-xs leading-5 text-neutral-500">{scene.visualPrompt}</p>
                        <button type="button" onClick={() => downloadScenePrompt(day.day, scene)} className="btn btn-secondary btn-sm mt-2">Download Nano Banana prompt</button>
                        <SceneImageUploader
                          storyId={selected.id}
                          day={day.day}
                          scene={scene.scene}
                          images={scene.images || []}
                          onUploaded={(images) => {
                            const currentPack = selected.scenePacks[String(day.day)];
                            if (!currentPack) return;
                            const updatedPack: StoryScenePack = {
                              ...currentPack,
                              scenes: currentPack.scenes.map((item) =>
                                item.scene === scene.scene ? { ...item, images } : item,
                              ),
                            };
                            setSelected((current) => current ? {
                              ...current,
                              scenePacks: { ...current.scenePacks, [String(day.day)]: updatedPack },
                            } : current);

                            const allScenesReady = updatedPack.scenes.length === 5 &&
                              updatedPack.scenes.every((item) => (item.images?.length || 0) >= 2);
                            if (allScenesReady && !updatedPack.audioPlan) {
                              setMessage("All five scenes have at least two analyzed images. Preparing the image-aware audio plan…");
                              void fetch(
                                "/api/survival/stories/" + encodeURIComponent(selected.id) +
                                  "/days/" + day.day + "/audio-plan",
                                { method: "POST" },
                              ).then(async (response) => {
                                const payload = await response.json();
                                if (!response.ok || !payload.ok) throw new Error(payload.error || "Audio planning failed.");
                                setSelected((current) => {
                                  if (!current) return current;
                                  const latestPack = current.scenePacks[String(day.day)];
                                  if (!latestPack) return current;
                                  return {
                                    ...current,
                                    scenePacks: {
                                      ...current.scenePacks,
                                      [String(day.day)]: { ...latestPack, audioPlan: payload.audioPlan },
                                    },
                                  };
                                });
                                setMessage("Day " + day.day + " is image-complete. Its image-aware audio plan is ready for local narration and editing.");
                              }).catch((error) => {
                                setMessage(error instanceof Error ? error.message : "Could not prepare the audio plan.");
                              });
                            }
                          }}
                        />
                      </div>)}
                    </div>}
                  </article>)}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
