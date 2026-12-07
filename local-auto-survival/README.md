# Auto Survival Local Studio

A separate, local-first workspace. It does not replace or modify the existing Next.js website.

## Start on Windows

1. Install Node.js 22 LTS.
2. Double-click \`Start-Auto-Survival.bat\`.
3. The browser opens at http://127.0.0.1:4177.
4. Create a project, save five scene prompts for a day, create images in Google Flow, then upload at least two images per scene.

## Local story and storyboard generation

The app uses a local Ollama text model to create the story in ten-day blocks. The first block creates the story bible; each following block continues from the same bible and the previous canonical days. It also generates one ten-day Short recap per block. For each day, the storyboard generator creates five scenes and two separate, consecutive Google Flow image prompts per scene (ten image prompts per day).

1. Install Ollama from https://ollama.com/download.
2. Double-click `Setup-Local-AI.bat` to download both local models (several GB of downloads).
3. Keep Ollama running and click **Generate next 10 days locally** in the project.
4. For each generated day, click **Generate five detailed scene prompts**.
5. Copy the two prompts for each scene into Google Flow, generate the images manually, and upload each image into its matching prompt slot.

The default text model can be changed with `AUTO_SURVIVAL_TEXT_MODEL`. Generation quality and speed depend on the computer's RAM/CPU/GPU. The local model may occasionally return invalid or incomplete structured output; the app validates each block and asks you to retry rather than saving an incomplete ten-day block.

## Local image understanding (no cloud vision API)

The app can analyze each uploaded image with Ollama running on the same computer.

1. Install Ollama from https://ollama.com/download.
2. Open a terminal and run \`ollama pull qwen2.5vl:3b\` once to download the default vision model.
3. Keep Ollama running. The app checks its local endpoint at \`127.0.0.1:11434\`.
4. In Local Studio, upload the two images for every one of the five scenes. With the default auto-processing checkbox enabled, the app starts image analysis, creates image-specific narration, generates local voice clips, and renders both vertical and landscape day videos once all ten required images are present. You can disable this and run each step manually.
5. The model describes visible content, checks whether it matches the scene prompt and narration, proposes image-specific spoken narration, and suggests environmental sound effects and image duration.

The model processes image bytes locally through Ollama. This feature does not send images to Google Flow, Gemini, OpenAI, or a hosted database. The model download requires disk space, and inference speed depends on the computer's RAM/CPU/GPU. Image analysis will remain unavailable until Ollama and the model are installed.

The default model can be changed by setting \`AUTO_SURVIVAL_VISION_MODEL\` before launching the server.


## Local sound effects and music (no paid assets)

Day renders include two enabled-by-default controls: **Add generated environmental sound effects** and **Add original ambient music**. Effects are synthesized from scratch as WAV files on the computer, using broad cues found in the image-analysis notes; music is a newly synthesized ambient bed shaped by the mood tags. You can turn either track off before rendering. Ten-day Shorts also use the generated effects and music by default. These are intentionally stylized procedural sounds, not realistic recordings, and should be listened to and adjusted before publishing. No sound libraries, cloud audio APIs, subscriptions or copyrighted music are required.

## Competitor learning (originality-first)

Open `http://127.0.0.1:4177/competitors.html` from the running Local Studio, paste a public YouTube channel URL (a handle URL such as `https://www.youtube.com/@channel` or canonical `/channel/UC…` URL), then choose **Analyze channel**. The app reads up to 15 recent entries from the channel's public YouTube RSS feed: titles, publication dates and descriptions. It sends only that public metadata to the locally running Ollama text model and stores a reusable learning profile in `data/competitor-learning.json`.

The profile extracts broad, transferable principles: hook approaches, title patterns, storytelling techniques, visual packaging lessons, content opportunities and creative rules. The saved rules are included in future ten-day story, five-scene storyboard, and ten-day Short storyboard prompts. They are guidance, not copied source material: the model is explicitly instructed not to reproduce competitor titles, scripts, scenes, characters or thumbnails. Re-analyze a channel when you want to refresh the profile; the newest analyzed channel becomes the active profile.

**Important evidence boundary:** this first version analyzes public RSS metadata only. It does not download or watch videos, fetch transcripts, inspect comments, or access view counts, click-through rates or audience retention. It cannot prove why a video performed well. Do not interpret its strategic suggestions as measured performance data. The feature requires internet access for YouTube's public channel page/feed and Ollama running locally for the analysis. No paid API is used.

## Local data and privacy

Projects and uploaded images are written under \`local-auto-survival/data/projects/\`. This directory is ignored by Git. The server binds only to \`127.0.0.1\` and is not exposed to the internet or your Wi-Fi network.

No image-generation API, hosted database, login, cloud storage, paid vision API, or speech API is enabled in this local workspace. Google Flow remains the manual image-generation step.

## Current implementation boundary

- Local project creation and persistence, 100-day story generation in ten-day blocks, one recap per block, five storyboard scenes per day, two image prompts per scene, and PNG/JPEG/WebP uploads.
- Each scene requires at least two images before the day can be analyzed.
- Local Ollama vision analysis stores a visual description, narration-to-image match, suggested spoken line, environmental sound design, mood, duration, and confidence for each image.
- The narration timeline uses the image-specific lines and sound-design notes produced by vision analysis. After the final required image for a day is uploaded, automatic processing can run analysis, narration planning, offline voiceover, and both day-video formats; at days 10, 20, …, 100 it also creates and renders the matching ten-day Short. At day 100 it assembles the full landscape long video when all 100 day renders are ready.
- On Windows, the app can use built-in System.Speech voices to generate one local WAV voiceover clip per image. No paid TTS API is used; available languages and voice quality depend on the voices installed in Windows.
- FFmpeg can render an analyzed day into a vertical 9:16 or landscape 16:9 MP4, with a matching SRT subtitle sidecar. Rendering uses only local files and the locally installed FFmpeg executable.
- FFmpeg renders day videos and ten-day Shorts locally; the long-video assembler requires all 100 landscape day renders. The local workspace story writer is separate from the existing Next.js text generator.
- The renderer now synthesizes original environmental sound layers locally (e.g. wind, rain, fire, water, footsteps, impacts and nature ambience) from the vision model's scene notes, and generates an original procedural ambient music bed. These are synthesized effects/music, not field recordings or downloaded stock tracks. Unknown visual/audio context produces silence rather than an invented specific effect. Day and Short renders mix voice, effects and music through FFmpeg; day rendering exposes independent on/off controls. Long-video assembly concatenates the already mixed landscape day videos. YouTube publishing is not included.

## Requirements

- Node.js 22 or newer.
- FFmpeg installed and available on PATH for video rendering (or set `AUTO_SURVIVAL_FFMPEG` to its executable path).
- Ollama, the `qwen2.5:7b` text model for story/storyboard generation, and the `qwen2.5vl:3b` vision model for image analysis (both models are downloaded locally).
- No npm packages are required by this local workspace.

Back up \`data/projects/\` to another local drive. Never commit this folder or API keys to GitHub.
