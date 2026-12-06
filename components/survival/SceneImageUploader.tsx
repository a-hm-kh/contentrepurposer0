"use client";

import { useRef, useState } from "react";

export interface SceneImageRecord {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
  analysis: {
    visualDescription: string;
    sceneMatch: string;
    continuityChecks: string[];
    audioDirection: string;
  };
}

export function SceneImageUploader({
  storyId,
  day,
  scene,
  images,
  onUploaded,
}: {
  storyId: string;
  day: number;
  scene: number;
  images: SceneImageRecord[];
  onUploaded: (images: SceneImageRecord[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setMessage("Uploading and analyzing images…");
    const additions: SceneImageRecord[] = [];
    try {
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.set("image", file);
        const response = await fetch(
          "/api/survival/stories/" + encodeURIComponent(storyId) +
            "/days/" + day + "/scenes/" + scene + "/images",
          { method: "POST", body: form },
        );
        const payload = await response.json();
        if (!response.ok || !payload.ok) {
          throw new Error(payload.error || "Image analysis failed.");
        }
        additions.push(payload.image as SceneImageRecord);
        onUploaded([...images, ...additions]);
      }
      setMessage("Analyzed " + additions.length + " image(s). " +
        Math.max(0, 2 - images.length - additions.length) + " more required to unlock the next stage.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not upload the images.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-dashed border-neutral-300 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-neutral-700">
          Images: {images.length} uploaded · minimum 2
        </p>
        <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className="btn btn-secondary btn-sm">
          {busy ? "Analyzing…" : "Upload images"}
        </button>
      </div>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" multiple
        className="hidden" onChange={(event) => void upload(event.target.files)} />
      {images.length > 0 && (
        <div className="mt-2 space-y-2">
          {images.map((image) => (
            <div key={image.id} className="rounded-md bg-neutral-50 p-2">
              <p className="text-xs font-medium text-neutral-700">{image.filename}</p>
              <p className="mt-1 text-xs leading-5 text-neutral-500">{image.analysis.visualDescription}</p>
              <p className="mt-1 text-xs leading-5 text-neutral-500">Audio direction: {image.analysis.audioDirection}</p>
            </div>
          ))}
        </div>
      )}
      {message && <p role="status" className="mt-2 text-xs text-neutral-500">{message}</p>}
    </div>
  );
}
