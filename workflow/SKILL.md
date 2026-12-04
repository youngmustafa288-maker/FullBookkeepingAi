---
name: bookai-workflow
description: Map of how BookAI works. Use when changing the AI workflow, client setup or exports.
---

# BookAI

AI reads documents and proposes entries. Code checks the money. A person approves. Code exports to the client's own accounting software.

- AI rules: `references/rules.md` (the only file sent to the AI, plus the output contract in `api/process.ts`)
- Client profile: `clients/<client>/` (profile, GL codes, suppliers, policies)
- Export formats: `exports/<software>.md` (for the exporter code, not the AI)
- Old detailed guides: `archive/` (not used)

When a person corrects the AI, offer to save it as a client rule in `policies.md`. Save only if they agree.
