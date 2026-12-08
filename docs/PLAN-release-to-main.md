# Plan: release drampt to `main` (0.7.0), and how every later version ships

> **Update (2026-12-08):** pull request #1 now holds 0.7.0 to 0.11.0, all tested together. The recommendation is now one release, tagged v0.11.0. See [PLAN-whats-left.md](PLAN-whats-left.md) § Release; this plan's steps still apply.

Status: **proposed, waiting for the owner's approval.** Two decisions are marked ◆. Written to be executed by a Claude session on branch `claude/determined-planck-u94w9l`. Read `CLAUDE.md` first.

## Why

People install drampt with `/plugin install drampt --marketplace kasdaededejoj/drampt`, which reads the repository's **default branch, `main`**. `main` holds only the initial commit (a two-line README), and all the work, 0.1 to 0.7, is on the working branch. Until it's merged, nobody who installs drampt gets it.

## Where things stand (checked)

- `main` is at `f2326cc` (Initial commit). The working branch starts from that same commit and is about 16 commits ahead, so the merge can't conflict: `main` just catches up.
- What lands on `main`:
  - the plugin `plugins/drampt/` (0.7.0)
  - `.claude-plugin/marketplace.json`, README, LICENSE (MIT), `.gitignore`
  - `docs/` (plans), `tools/` (browser tests, test-page build), `CLAUDE.md`
- About 50 files; 2.8 MB of it the bundled libraries (Paper.js, perfect-freehand, three.js and its add-ons, all MIT).

## Decisions for the owner ◆

1. **◆ Public or private repository.**
   - **Public:** anyone can read the code and install drampt.
   - **Private:** only people the owner invites on GitHub, who also need a GitHub login on their own computer (an SSH key, or `gh auth login` then `gh auth setup-git`), since the install never asks for one.

   Check it under the repository's **Settings → General → Danger Zone → Change visibility**. The README's install section is the same either way; for private, add one line about the login.
2. **◆ Merge style.** **Create a merge commit** (recommended; keeps the version-by-version history readable) or **Squash and merge** (one tidy commit on `main`).

Recommended and assumed below unless the owner says otherwise:
- keep `docs/`, `tools/` and `CLAUDE.md` on `main` (they're how a later session or a collaborator carries on; they don't affect installing)
- release **0.7.0 now**, then ship 0.8.0 as the next pull request

## Step 1: final checks before the pull request (nothing published)

1. **Tests**, all from a scratch folder with the server running (see `tools/README.md`):
   - `brushes.js`, `studio.js`, `scope.js`, `narrow-and-pressure.js`, `3d.js`, `3d-shape.js`
   - `claude plugin validate ./plugins/drampt`
   - `claude plugin validate .` (the marketplace file)
   - `claude plugin test ./plugins/drampt`
   - Record the counts.
2. **Secrets:** scan the whole working tree for keys and tokens: the plugin-authoring skill's `scan_secrets` tool if it's available; otherwise say so and read instead.
3. **Read every file that will be public** for what shouldn't be:
   - personal details: the owner's email must not appear (the GitHub handle `kasdaededejoj` is fine, it's the repository's owner)
   - internal hostnames or URLs
   - someone else's material: the vendored libraries keep their licence headers, and `vendor/LICENSES.txt` lists them all
   - anything copied from elsewhere
   - Confirm `drampt-sketches/` (users' saved sheets) is in `.gitignore`.
4. **A clean install from the branch:**
   - Set `HOME` to an empty scratch folder.
   - `claude plugin marketplace add <local clone>`, then `claude plugin install drampt@drampt`.
   - `claude plugin list` shows it enabled at 0.7.0.
   - Start the server the way the mod does and load the page.

## Step 2: open the pull request

- **From** `claude/determined-planck-u94w9l` **into** `main`. Title: **drampt 0.7.0: 2D drawing studio and 3D studio**.
- **Body:**
  - what drampt is, in two lines
  - what each version added, 0.1 → 0.7, one short paragraph each
  - **how to try it before merging** (the clone-and-install lines)
  - the test counts from Step 1
  - known limits (from the README: no cloth simulation, sculpting doesn't remesh, Loft sections not editable as curves, GLB/STL/USDZ save from the plugin only)
  - a link to the test page
- **Check for a pull-request template** in the repository first and follow its headings if there is one (there wasn't at last check).
- After opening, ask the owner whether to watch the pull request for comments and checks.

## Step 3: the owner merges

On GitHub, with the merge style chosen above. Nothing for Claude to do here: Claude never merges.

## Step 4: after the merge

1. **Install from GitHub as a stranger would**, in a fresh `HOME`:
   - `claude plugin marketplace add kasdaededejoj/drampt`, then `claude plugin install drampt@drampt`
   - Check the version is 0.7.0 and `/drampt` starts the studio
   - If the repository is private, this needs the container's GitHub access; say which way it was tested.
2. **Tag the release:** `git tag v0.7.0` on the merge commit and push the tag, so people can point at an exact version. Write release notes from the pull request's body: on GitHub (Releases → Draft a new release) if the session's GitHub tools allow it; otherwise give the owner the text to paste.
3. **Restart the working branch from the new `main`.** The pull request is merged, so later work starts fresh from `main` under the same branch name (`git fetch origin main && git checkout -B claude/determined-planck-u94w9l origin/main`). The next version goes in a new pull request, never stacked on the merged one.

## Step 5: how every later version ships

For 0.8.0 (2D polish and 3D relief), 0.9.0 (mobile and tablet), and so on:
1. Build on the working branch, restarted from `main`.
2. Bump the version in `plugins/drampt/.claude-plugin/plugin.json`.
3. Run all the tests; send the owner screenshots of every changed screen (`CLAUDE.md`).
4. Open a pull request into `main` titled **drampt 0.X.0: …**.
5. The owner merges; tag `v0.X.0`.

**To update, people run:**

```bash
claude plugin marketplace update drampt
```

```bash
claude plugin update drampt@drampt
```

Put these two lines in the README's install section, under "Updating".

## Done when

- `main` has drampt 0.7.0 and `v0.7.0` is tagged
- a fresh install from GitHub works
- the README has the update lines
- the working branch is restarted from `main`, ready for 0.8.0
