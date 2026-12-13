# Status

## Start here (handoff written 2026-12-13)

**Chunk 0 done** (scaffold). **Next: chunk 1, product + design spec, on Fable 5.2** (PLAN → Chunk 1).

Before chunk 1 starts, Yaksh should answer the open items in `docs/brainstorming/decisions.md`:
the name (Case Atlas proposed), desktop-first vs. phone-readable reading pages, and whether the
seeded-model approach and question types are approved. Chunk 1 can start with the proposals as
defaults if he says "go ahead".

**Everything from the 2026-12-13 chat is in the repo**: the plan (`docs/PLAN.md`), decisions and
open questions (`docs/brainstorming/decisions.md`), what to keep/change from the prototype
(`prototype-review.md`), the prototype's three cases as content (`prototype-cases.md`, the
source for porting case 1 in chunk 2), and industries × case types (`industries.md`). The original
prototype HTML is not committed (real company name). If Yaksh wants it kept locally, it goes in
`private/` (gitignored).

GitHub repo: not created yet. When Yaksh shares the link: `git remote add origin <url>`, push
`main` (personal identity applies automatically under `~/Documents/Personal/`).

## Done

### Chunk 0: scaffold (2026-12-13)
- Folder + `git init` on `main`; CLAUDE.md, STATUS.md, docs/PLAN.md, docs/brainstorming/.
- Reviewed the prototype he was given (not committed: real company name, public repo). Kept: the
  data-cut budget, rule-out slices, three-part synthesis, the policy simulator, model answers.
  Changed: numbers must come from a seeded model (the prototype's case 1 doesn't reconcile: blends
  to 13.84 % not 13.66 %, mix effect −0.17 pp not the −0.35 pp its answer key rewards), better
  question types, content as data, the Atlas theme, fictional companies.
