# Submission checklist

Kiroween 2026 submission requirements, summarised in our own words from the public rules at https://kiroween.devpost.com/rules (section 4 "How To Enter", checked 2026-11-29). The live rules page is authoritative.

**Deadline: Dec 4, 2026, 14:00 PT.** No extensions, and late submissions are not accepted.

The release agent (`.kiro/agents/release.md`) maintains this file. It checks an item only when it has read the evidence in the repository, or when the user confirms an item that files cannot show.

## Project

- [ ] The project is a working application built with Kiro (IDE, CLI, Web or Crew).
- [ ] The project was created during the submission period (from Oct 30, 2026), and any pre-existing code or assets it uses are disclosed.
- [ ] Every third-party SDK, API, dataset and asset is used within its license or terms.
- [ ] The project installs and runs consistently on its intended platform and works as the video and description show.

## Repository

- [ ] The code is in a public GitHub repository (not GitLab or Bitbucket).
- [ ] The repository holds all source code, assets and instructions needed to run the project.
- [ ] An OSI-approved open source license file is at the root, and GitHub detects it and shows it in the About section.
- [ ] The `/.kiro` directory is at the repository root with specs, hooks and steering.
- [ ] Neither `/.kiro` nor any of its subfolders is listed in `.gitignore`.

## Devpost submission form

- [ ] URL to the working application. If judges need credentials, they and testing instructions are in the form.
- [ ] Text description of the project's features and functionality.
- [ ] Demo video: under 3 minutes, shows the project running on its target device, public on YouTube, linked in the form.
- [ ] The video has no third-party trademarks, copyrighted music or other material used without permission.
- [ ] Category: Costume Contest.
- [ ] Bonus categories chosen, each with its extra details (for example Best Kiro Crew App: the GitHub URL of the Crew app and a description of its features).
- [ ] All submission material is in English.
- [ ] The project stays free to test, with no restrictions, for the sponsor, administrator and judges until the judging period ends.

## Write-up on how Kiro was used

- [ ] Kiro IDE, CLI, Web and Crew: which were used and how they differed.
- [ ] Custom agents: which were created, in which Kiro app, and their effect on the build.
- [ ] Agent hooks: which workflows were automated and how they helped.
- [ ] Spec-driven development: how the specs were structured, how it helped, and how it compared with vibe coding.
- [ ] Steering docs: how steering improved Kiro's responses and which strategy helped most.
- [ ] MCP: what extending Kiro made possible or easier.
- [ ] Property-based testing: what it caught that unit tests missed, and which requirements used it.
- [ ] Kiro powers: which powers were used and which third-party tooling they brought in.

## Separate goal: Elgato Marketplace (not a submission requirement)

This goal never blocks the submission (`.kiro/steering/decisions.md`).

- [ ] The Stream Deck plugin listing is live on the Elgato Marketplace before Dec 16, 2026, when judging starts.
