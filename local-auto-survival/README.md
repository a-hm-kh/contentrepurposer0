# Auto Survival Local Studio

An isolated local-first workspace. It does not replace or modify the existing Next.js website.

## Start on Windows

1. Install Node.js 22 LTS.
2. Double-click Start-Auto-Survival.bat.
3. The browser opens at http://127.0.0.1:4177.
4. Create a project, add day/scene prompts, create images in Google Flow, then upload them here.

## Local data

Projects and images are written under data/projects/. This folder is ignored by Git. The local server binds only to 127.0.0.1 and is not exposed to the internet or Wi-Fi network.

## Current implementation boundary

- Local project metadata and image files are stored on this computer.
- Five scenes per day are supported.
- Each scene requires at least two uploaded images before an audio timeline can be created.
- The timeline currently allocates each scene narration excerpt across its images and stores image paths. It does not yet synthesize speech or render video.
- Visual AI analysis is not enabled in this first local shell. Do not send images to a remote model until provider free-tier eligibility and any possible charges are reviewed.
- Google Flow remains the manual image-generation step.

## Requirements

- Node.js 22 or newer.
- No npm packages, hosted database, login, paid image API, or cloud storage required.

Back up data/projects/ to another local drive. Never commit that folder or API keys to GitHub.
