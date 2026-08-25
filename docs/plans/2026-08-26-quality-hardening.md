# 7702 AI Studio Quality Hardening Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Improve dependency security, local server and proxy safety, first-load performance, animation efficiency, and automated verification without changing existing product workflows.

**Architecture:** Keep the browser-to-`/proxy`-to-provider flow intact while adding validation and resource limits at the proxy boundary. Split server construction from process startup for integration testing, and defer loading heavy React workspaces until the user enters them.

**Tech Stack:** React 19, TypeScript 6, Vite 8, Zustand 5, Node.js HTTP/fetch, Node test runner

---

### Task 1: Add the verification harness and repair dependency advisories

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`

**Step 1: Add test and check scripts**

Add `test` using `node --test` and `check` that runs tests, lint, and build.

**Step 2: Apply safe transitive dependency fixes**

Run: `npm audit fix`

Expected: `postcss`, `nanoid`, and `brace-expansion` move to patched versions within existing dependency ranges.

**Step 3: Verify the dependency tree**

Run: `npm audit --audit-level=moderate`

Expected: zero known vulnerabilities.

### Task 2: Harden and test the shared proxy

**Files:**
- Modify: `proxy.mjs`
- Create: `test/proxy.test.mjs`

**Step 1: Write failing proxy boundary tests**

Cover HTTP(S)-only targets, base-path preservation, optional host allowlists, request-body limits, PATCH preflight support, hop-by-hop header removal, and upstream failure status mapping.

**Step 2: Run the focused test**

Run: `node --test test/proxy.test.mjs`

Expected: FAIL because validation and size-limit helpers do not exist yet.

**Step 3: Implement minimal proxy hardening**

Export small pure helpers for configuration, target URL construction, and body reading. Keep streaming response behavior and map expected client errors to 400/413 instead of 502.

**Step 4: Re-run the focused test**

Run: `node --test test/proxy.test.mjs`

Expected: PASS.

### Task 3: Harden and test the production static server

**Files:**
- Modify: `server.mjs`
- Create: `test/server.test.mjs`

**Step 1: Write failing HTTP integration tests**

Use a temporary `dist` directory and an ephemeral port to verify security headers, immutable caching for hashed assets, revalidation for HTML, HEAD behavior, SPA fallback, and traversal rejection.

**Step 2: Run the focused test**

Run: `node --test test/server.test.mjs`

Expected: FAIL because the current module starts immediately and does not expose a server factory.

**Step 3: Refactor server creation and static path resolution**

Export `createAppServer`, keep the CLI entry point, bind to `127.0.0.1` by default, and add consistent response/security/cache helpers.

**Step 4: Re-run the focused test**

Run: `node --test test/server.test.mjs`

Expected: PASS.

### Task 4: Reduce initial bundle and animation overhead

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/components/layout/MainLayout.tsx`
- Modify: `src/components/effects/ParticleField.tsx`
- Modify: `index.html`
- Delete: `src/components/effects/MouseGlow.tsx`
- Delete: `src/components/layout/TopBar.tsx`

**Step 1: Capture the baseline build**

Run: `npm run build`

Expected: one JavaScript bundle around 339 kB before compression.

**Step 2: Add route-level and modal-level lazy loading**

Load `MainLayout` after leaving the home screen and `SettingsModal` on first open, with accessible loading fallbacks.

**Step 3: Make decorative animation lifecycle-aware**

Fix the resize-listener identity, stop the animation for reduced-motion users and hidden tabs, and restart it when visible.

**Step 4: Remove external font blocking and unused components**

Use the existing system font stack and remove two unreferenced components.

**Step 5: Rebuild and inspect chunks**

Run: `npm run build`

Expected: the home entry chunk is materially smaller and heavy workspaces are emitted as lazy chunks.

### Task 5: Document, verify, and publish

**Files:**
- Modify: `.env.example`
- Modify: `README.md`

**Step 1: Document server controls and verification commands**

Describe `HOST`, `PROXY_ALLOWED_HOSTS`, `PROXY_MAX_BODY_MB`, and `PROXY_TIMEOUT_MS`, including the warning for non-loopback deployments.

**Step 2: Run the complete quality gate**

Run: `npm run check`

Expected: tests, lint, type-check, and production build all pass.

Run: `npm audit --audit-level=moderate`

Expected: zero known vulnerabilities.

**Step 3: Review and commit**

Run: `git diff --check` and `git status --short`.

Expected: only planned files are changed and no whitespace errors are reported.

**Step 4: Push to GitHub**

Push the completed commit to the configured `origin` branch requested by the repository workflow.
