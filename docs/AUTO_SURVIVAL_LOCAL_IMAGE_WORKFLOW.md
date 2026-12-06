# Auto Survival — manual image creation and local intake

## Intended creator workflow

1. Generate a 100-day story in ten-day blocks.
2. Generate a five-scene storyboard for each day.
3. Download the two prompt variants for each scene and create the images manually in Google Flow.
4. Run the studio locally, then upload the resulting PNG, JPEG or WebP images to the matching scene.
5. The local intake endpoint sends each image and its scene context to Gemini Vision for visual analysis. The analysis records visible content, scene match, continuity observations and suggested narration/audio direction.
6. A scene is considered visually complete when it has at least two analyzed images. A day is complete when all five scenes have at least two images (ten minimum images per day).
7. Only after visual completeness should the next audio-planning and local editing stage run.

## Local media safety

- Uploaded images are written to ./data/auto-survival/<story-id>/day-<n>/scene-<n>/.
- ./data/ is ignored by Git. Image files must never be committed.
- Set AUTO_SURVIVAL_LOCAL_MEDIA=true only while running the studio on the creator's own computer. Upload is disabled otherwise.
- Image understanding uses the Gemini API, not Google Flow. It is disabled unless AUTO_SURVIVAL_ENABLE_GEMINI_VISION=true.
- Before enabling Gemini Vision, check the Google AI Studio quota and billing status for the API key. A free Flow account does not guarantee free Gemini API image analysis. The app does not generate images through an API.
- API keys belong in the local .env.local file and must never be committed.

## Current implementation boundary

This change implements five-scene storyboards, two prompt variants per scene, local image intake, and vision-analysis metadata. It does not yet implement local text-to-speech, subtitle timing, FFmpeg rendering, or automatic YouTube publishing. Those remain later stages; publishing must stay manual and user-approved.

## Important architecture note

The existing Next.js story workspace still uses the repository's current Auth.js sign-in and PostgreSQL database for story records. This commit makes the uploaded media itself local-disk-only; it does not yet convert the entire product into a standalone desktop/local-first application. A later phase must remove the hosted account/database dependency and provide a local launcher plus local story metadata storage before calling the whole studio fully local.
