# Prompt for an all-day agent session

Paste this into a Claude Code session on the AdShrink GitHub repo. You can start one on the web at claude.ai/code, or ask Claude Duet to start it for you.

---

You're working on AdShrink, a cross-browser (Chromium + Firefox) Manifest V3 extension in this repo. Read CLAUDE.md, README.md and ROADMAP.md first, and follow CLAUDE.md's rules.

Goal for this session: get as far through ROADMAP.md as you can, in order, starting with v0.2.

How to work:
1. Pick the next unchecked item. Write a short plan in the PR description or commit message, then build it.
2. Run `python test/e2e.py`. For every new adapter or behavior, add a mock page under `test/` and checks to the e2e test. Don't move on until all tests pass.
3. Commit after each finished item with a clear message, and check it off in ROADMAP.md.
4. If a site's real page structure is needed (for example Twitch's or Rumble's ad markup) and you can't load the real site, build the adapter from the best information you can find, mark it "unverified" in ROADMAP.md, and move on.
5. Work on a branch named `agent/<date>` and open a pull request at the end. Don't merge it, don't publish to any store, and don't create release tags.

At the end, write a summary in the pull request: what's done, what's unverified, what needs me (for example store accounts or testing on real sites), and what's next.
