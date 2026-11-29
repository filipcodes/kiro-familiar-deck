---
inclusion: fileMatch
fileMatchPattern: "packages/website/**"
---

# Website engineering rules

General engineering rules are in `engineering.md`.

- Web performance is a priority: fast load, nothing heavy on the main thread.
- Self-host fonts; no remote font fetch (required for GDPR compliance in Germany).
- Order the HTML `<head>` correctly in regards to performance and blocking.
- Provide minimal SEO and an `llms.txt` so automated (agentic) reviewers can read the site.
