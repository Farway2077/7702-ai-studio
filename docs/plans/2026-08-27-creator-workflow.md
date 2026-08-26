# Creator Workflow Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make image and video generation model-aware, consistent, cancellable, and easier to operate across chat and canvas.

**Architecture:** Centralize image capability inference and normalization in a pure configuration module, persist separate chat/image/video selections with migration, and reuse a single settings control in both creation surfaces. Propagate cancellation through adapters and make validation explicit at the UI boundary.

**Tech Stack:** React 19, TypeScript, Zustand, Vite, Vitest, Tailwind CSS

---

### Task 1: Add testable image capability and settings migration primitives

**Files:**
- Create: `src/config/imageGeneration.ts`
- Modify: `src/types/index.ts`
- Modify: `src/store/settingsStore.ts`
- Test: `src/config/imageGeneration.test.ts`
- Test: `src/store/settingsStore.test.ts`

1. Write failing tests for GPT Image, DALL·E 3, Gemini and generic model profiles, incompatible-setting normalization, and legacy `model` migration.
2. Add Vitest and wire it into `npm test` without removing the existing Node server tests.
3. Implement the capability resolver, shared presets and migration helper.
4. Run the focused tests and confirm they pass.

### Task 2: Rebuild chat and canvas image settings around capabilities

**Files:**
- Create: `src/components/image/ImageGenerationSettings.tsx`
- Create: `src/components/image/ImageResultActions.tsx`
- Modify: `src/components/chat/ChatInput.tsx`
- Modify: `src/components/chat/ImageCard.tsx`
- Modify: `src/components/canvas/CanvasAIGenCard.tsx`
- Modify: `src/components/canvas/InfiniteCanvas.tsx`

1. Add a reusable settings control covering image model, aspect ratio, resolution tier, quality, style and count.
2. Split chat and image model selectors, normalize dependent values on every model change, and expose image count in chat.
3. Replace canvas-local presets with the same control and fix AI-image reference selection.
4. Add preview/open/download actions and accessible labels/focus states.

### Task 3: Make image requests honor settings and cancellation

**Files:**
- Modify: `src/types/index.ts`
- Modify: `src/api/adapters.ts`
- Modify: `src/api/canvasAPI.ts`
- Modify: `src/hooks/useChat.ts`
- Modify: `src/hooks/useCanvasAI.ts`
- Test: `src/config/imageGeneration.test.ts`

1. Extend image quality types and adapter contracts with `AbortSignal`.
2. Make fetches, async polling and retry waits abortable.
3. Map Gemini dimensions to official aspect-ratio and image-size fields.
4. Ensure canceled work cannot append stale results or overwrite current UI state.

### Task 4: Close video workflow gaps

**Files:**
- Create: `src/config/videoGeneration.ts`
- Modify: `src/components/video/VideoGenPanel.tsx`
- Modify: `src/hooks/useVideoGen.ts`
- Modify: `src/store/videoStore.ts`
- Test: `src/config/videoGeneration.test.ts`

1. Write failing tests for mode-specific required images.
2. Implement pure validation helpers and use them to disable generation with a concrete explanation.
3. Persist the selected video model and label polling cancellation accurately.
4. Mark locally stopped tasks consistently and keep completed-task cleanup coherent.

### Task 5: Verify and release

**Files:**
- Modify: `README.md` only if user-facing behavior needs documentation.

1. Run focused tests, then `npm run check`.
2. Run `npm audit --audit-level=moderate` and `git diff --check`.
3. Launch the app and visually inspect chat, canvas and video flows in a desktop browser, including empty, expanded-settings, loading and validation states.
4. Review the final diff for accidental changes.
5. Fetch and rebase onto `origin/main` if needed, rerun the release gate, commit, and push to GitHub.
