# Paper Copilot

[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=wyxu95.paper-copilot) · [简体中文](README.zh-CN.md) · [User guide](docs/guide.md) · [Releases](https://github.com/wyxu95/pdf-local-copilot/releases/latest)

Select a passage or figure in a PDF and ask **Codex** or **Claude Code** to revise the LaTeX source. Review each edit in VS Code’s diff editor alongside the live [TeXpresso](https://github.com/let-def/texpresso) preview.

![Reviewing a LaTeX edit alongside the highlighted PDF and Paper Chat](docs/images/review.png)

## Prerequisites

Use VS Code 1.96+ with Git, TeX Live or MacTeX (`latexmk` and SyncTeX), and a signed-in Codex or Claude Code CLI.

Install the extension and its [native dependencies](docs/guide.md#prerequisites) on the machine that hosts your project. Packages support Apple Silicon Macs and Ubuntu 24.04 (x64 or ARM64). On Windows, use [WSL2 or Remote SSH](docs/windows-remote.md).

## Quick start

1. Open the project folder and main `.tex` file. Run **Paper Copilot: Check Setup**, then **Paper Copilot: Open Paper**.
2. Select text in the PDF, click **Add Annotation**, and write a request such as “Shorten this paragraph and keep both citations.” Click **Send Task**.
3. Open **Current Changes** to review the edits. Click a PDF marker to accept, reject, or follow up on a change.

The agent edits your project files directly. Add `.pdf-local-copilot/` to `.gitignore` to keep annotations, conversations, and review history out of Git.

[Agent settings](docs/guide.md#agents-models-and-profiles) · [Build from source](docs/guide.md#build-a-vsix) · [Credits and licenses](docs/guide.md#credits-and-licenses)
