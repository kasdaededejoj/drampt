# START HERE: drampt, for any AI (ChatGPT, Claude, Codex)

Read this first whenever you work in this repo. Created 2026-12-02 [Claude] at Adam's request: "add a start-here doc for all of them, and ensure chatgpt knows where to begin and what to note."

**drampt** is, in Adam's README: "a mod for drawing and 3d objects in claude code". It has just started.

## 1. Begin with the master

This is one of Adam's projects. All of them share one master: the private repo **[kasdaededejoj/completeness](https://github.com/kasdaededejoj/completeness)**. Read, in order:
1. `START_HERE.md`: who Adam is, the projects, hard rules, every command word (LD, go, save, cross save, update me…), workflows.
2. `PREFERENCES.md`: how he wants you to respond.
3. `MASTER_HANDOVER.md`: where every project stands and what is waiting on him.

Pull it fresh each session. If you can't reach it, say so to Adam and work from sections 2 and 3 below.

## 2. Adam's preferences (the essentials)

The full and winning copy is completeness `PREFERENCES.md`; if this list ever differs from it, that file wins (the command *cross save* keeps this block in step).

- **Lead with the answer,** in plain words, no jargon. He is a fashion designer, not a software engineer: explain software choices plainly before building.
- **Help him decide; never decide for him.** Short answers or multiple-choice options; execution is batched once he chooses.
- **At most two or three questions at a time,** all before planning. Once he says go, finish without asking. Clarify when unsure, and say which reading you took.
- **Be a critical thinking partner:** weigh strengths and weaknesses, audit assumptions, say honestly what would make an idea fail. Ground practical advice in Singapore.
- **Visuals in HTML/CSS or SVG,** never ASCII; drawings and designs are vectors.
- **Research:** open pages after searching, clickable links, an X/10 accuracy rating on factual claims, one or two fresh sources.
- **After a task:** Follow-Up Actions for analyses, one or two worthwhile enhancements, and **record the change in GitHub in the same turn** (`CHANGELOG.md` under Improved / Added / Removed, plus the handover where there is one), pushed before you reply.
- **He is learning 3D, music and drawing from scratch:** teach one fundamental at a time, plainly.

## 3. Hard rules (never)

- No tokens, passwords, keys or secrets in any file or commit; never ask for or store a token.
- Garment R&D never goes in GitHub (unreleased garment files and specs, pricing, MOQ, rarity).
- The brand's name is withheld: write **???**; never guess or look it up.
- Never sign in, type passwords or accept terms for Adam; every download needs his OK in chat (file, site, size).
- Keep personal health details out of every repo.
- Pull before editing, one writer per batch, never rewrite another AI's entries; tag your work (`[ChatGPT]`, `[Claude]`, `[Codex]`).

## 4. This project

- **Status (2026-12-02):** one commit (the README) plus these start-up files. Adam is setting it up; there is no plan yet.
- **Update (2026-12-02) [Claude, drampt build session]:** drampt is built through 0.10.0 on branch `claude/determined-planck-u94w9l` (pull request #1). Read `README.md` for what it does, then `docs/ROADMAP.md` for the plans in order (`docs/PLAN-*.md`, one per version) and `CLAUDE.md` for how to work on it (tests, checks, screenshots for Adam).
- **Read, in order:** this file → `README.md` → `CHANGELOG.md`. When a plan exists, it goes in `docs/PLAN.md`.
- **Related skills in the master** (completeness `SKILLS.md`): 3D (Three.js + React Three Fiber; Adam's own drawings first) and Drawing (vectors, not ASCII; when teaching, show the wrong way and the right way).

## 5. What to note here

- **There is no plan yet:** before building, ask Adam (two or three questions at a time) what drampt should do, for whom, and where it runs.
- **Every change goes in `CHANGELOG.md`** under Improved / Added / Removed, pushed after every executed step; run the project's checks before pushing code once it has them.
- Adam is learning drawing and 3D from scratch: explain plainly as you go.

## 6. Begin (checklist)

1. Read the master (section 1), then `README.md` and `CHANGELOG.md`.
2. Ask Adam what drampt is for before planning anything.
3. Record every change in `CHANGELOG.md` in the same turn and push.
