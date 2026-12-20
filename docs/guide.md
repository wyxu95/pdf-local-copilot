# Paper Copilot user guide

[Quick start](../README.md) · [简体中文](guide.zh-CN.md)

## Build and install

Install [Paper Copilot](https://marketplace.visualstudio.com/items?itemName=wyxu95.paper-copilot) in the VS Code window where you open your project. For Remote SSH or WSL, install it on the workspace host. If you have the development build (`local-paper-tools.pdf-local-copilot`), disable it before enabling `wyxu95.paper-copilot`. Existing `pdfLocal.*` settings and project files in `.pdf-local-copilot/` keep their original names.

Release packages target **macOS Apple Silicon**, **Ubuntu 24.04 x64**, and **Ubuntu 24.04 ARM64**. Windows VS Code uses its WSL2 or Remote SSH workspace host to run the backend. Choose the VSIX for that host. The PDF, chat, and native VS Code components remain in the Windows window. See the [Windows and remote installation guide](windows-remote.md).

Native binaries link against the target host's libraries. The Git repository contains the extension source and the TeXpresso patches. `vendor/`, `native/`, and generated VSIX files are local build outputs.

### Prerequisites

- VS Code 1.96 or later and Git on the workspace host. Source builds also use Node.js 22 or later, npm, and a C/C++ toolchain with Make.
- TeX Live or MacTeX, including `latexmk`, `synctex`, `kpsewhich`, and the engines/packages used by your paper. Bibliography builds use the installed BibTeX or Biber.
- Codex CLI or Claude Code CLI, installed and authenticated independently.
- TeXpresso's native dependencies. On macOS, the tested dependency setup uses Homebrew:

```sh
brew install mupdf-tools sdl2 pkgconf harfbuzz freetype graphite2 fontconfig libpng icu4c@78
```

The existing native build was validated with MuPDF 1.25.2 and ICU 78.3. See the pinned upstream [build instructions](https://github.com/DominikPeters/texpresso/blob/df8b0941ef19b36377014d18a9a264f3591280b1/INSTALL.md) for dependency details and other environments.

Ubuntu 24.04 runtime dependencies and installation steps are in the [remote guide](windows-remote.md). For a source build, install the packages listed in `scripts/linux-build-packages.txt` with your system package manager.

### Build a VSIX

```sh
git clone https://github.com/wyxu95/pdf-local-copilot.git
cd pdf-local-copilot
npm ci
npm run native:build
npm run check
npm run package
code --install-extension artifacts/paper-copilot-0.8.26-darwin-arm64.vsix
```

### Download a release

Open [Releases](https://github.com/wyxu95/pdf-local-copilot/releases/latest), download
the `.vsix` under **Assets**, and install it with **Extensions: Install from VSIX…**.
Choose `darwin-arm64`, `linux-x64`, or `linux-arm64` to match the workspace host.
Connect the window to WSL or SSH before installing a remote package. Run
**Paper Copilot: Check Setup** to inspect the backend host and its tools.

Open your paper's project folder, trust the workspace, and open the main `.tex` file. Click **Paper Copilot: Open Paper** in the editor title bar. The extension opens the current PDF to the right of the source, followed by the paper conversation.

An existing PDF can also be opened with **Open With… → Paper PDF Annotations**. Main-file discovery supports a matching `.tex` filename and `% !TeX root = …` directives.

### Update an installed copy

After pulling changes, rebuild with `npm ci`, `npm run native:build`, and `npm run package`. Install the newly generated VSIX and run **Developer: Reload Window** to activate it. `npm run build` is also used by the F5 extension-development configuration in [.vscode/launch.json](../.vscode/launch.json).

For a Mac used both directly and through Remote SSH, install and verify the same
build in both extension stores with
`npm run install:mac -- artifacts/paper-copilot-0.8.26-darwin-arm64.vsix`.
Reload both windows. **Check Setup** reports the version and installation path
used by each window.

## Annotate and review

### 1. Put the request next to the text

![An inline PDF annotation editor with a Send task button](images/annotate.png)

Select a passage, click **Add Annotation**, and describe the change. **Send Task** saves and submits that annotation immediately. To combine several annotations with an overall instruction, select them in the **PDF Annotations** sidebar and use its send button.

### 2. Continue the conversation and review the result

The conversation streams replies, tool calls, and command output. **Enter** sends a chat message. **Shift+Enter** inserts a newline. New tasks wait in the same session when the agent is busy.

Choose the model, reasoning effort, and permissions below the composer. Paper Copilot remembers these choices for each agent. Select **Settings** to use the CLI configuration.

| Agent | Permission modes | Setting |
| --- | --- | --- |
| Claude Code | Edit automatically (default), Plan only, Full access | `permissions.defaultMode` in the user’s `settings.json`, then the project’s `.claude/settings.json` and `.claude/settings.local.json` |
| Codex | Edit workspace (default), Read only, Full access | `sandbox_mode` in `config.toml` |

- Type `/` to list the selected Claude agent’s commands and skills. Press **Tab** or **Enter** to complete a command.
- Click **+** to attach files. Paper Copilot references project files in place and copies external files.
- Paste files or screenshots with **Cmd+V** or **Ctrl+V**. The agent receives images directly and other files as paths.

Click a change in **Current Changes** to open its source diff. Click a PDF change marker to see the originating annotation or conversation request. The review card supports **Accept Change**, **Reject Change**, and **Follow Up**.

Each turn compares against the working draft immediately before that turn. Accepting a change confirms the current edit. Rejecting it restores that part of the source. Accepted entries and their PDF decorations leave the pending list.

Git commits also confirm the changes they contain. Committed edits automatically
leave **Current Changes** and their PDF decorations are cleared. Partial staging
confirms only the committed portion. Other edits and files remain pending. These
confirmations preserve the working files and the original annotation links.

### 3. Browse the versions you approved

![Local approval checkpoints and a read-only historical diff beside the current PDF](images/history.png)

Expand **Local History**, then click a file under a checkpoint. Its historical diff is read-only, while the manuscript and PDF continue to show the current working draft.

One batch approval creates one checkpoint containing the accepted changes. Saving, agent completion, and rejection create no checkpoints. History covers the current Git HEAD scope. A new commit clears the old checkpoint files and closes their historical diff tabs. **Undo Round** separately restores a round after checking for later edits.

*Screenshots show the included demo paper in an isolated development workspace. Agent replies are produced by the deterministic test CLI. The interface defaults to English. Authored annotations and agent output retain their original language.*

### Preview citations, figures, and tables

![A citation hover popup showing the rendered bibliography entry](images/reference-preview.png)

Hover a linked citation number, Figure number, or Table number to open a preview
of its target from the current rendered document. Move into the popup to inspect
it. Long previews scroll inside the popup. Moving away or pressing **Escape**
closes it. Click the reference or **Go to Target** to navigate to its page.
**Ctrl/Cmd+click** continues to open the corresponding LaTeX source.

Previews use the document's internal hyperlinks, typically produced by
`hyperref`. Bibliography entries and float regions are cropped from the local
rendered page. Editing or rebuilding the paper refreshes the preview cache.
Each number in a grouped citation has its own target. Preview content keeps the
paper's current display scale. A full-width figure or reference occupies its
rendered line width. Wide content scrolls horizontally within a narrow editor.
The preview region is rendered again at the display's pixel density, including
Retina screens. Zooming creates a sharper render at the new size.

### Print the live preview

Click the printer in the PDF title bar or press **Ctrl+P** to print the current preview. The printout includes all pages and any unsaved edits shown in the live preview. The same **Paper Copilot: Print PDF** command is available in the PDF context menu. On a Mac, the macOS print panel opens directly, with page previews, printer, and page range. Set `pdfLocal.macPrinter` to the printer name shown in the macOS print panel to preselect it for Paper Copilot. In a Remote SSH window, the PDF opens in your local browser through a forwarded link, ready to print.

## Agents, models, and profiles

Use the agent selector below the conversation, then choose a model and reasoning effort. Paper Copilot remembers those choices per agent in its VS Code extension storage and passes them as CLI options for each turn. **Default** uses the CLI's configuration. **Other Model…** accepts a CLI-supported model name. Codex suggestions come from its local model cache, and Claude suggestions include aliases and models from the selected profile.

Open **Paper Copilot: Agent Settings** from the Command Palette. All executable and configuration paths refer to the workspace host.

| Built-in agent | Executable setting | Configuration directory setting |
| --- | --- | --- |
| Codex | `pdfLocal.codexPath` | `pdfLocal.codexConfigDir` sets `CODEX_HOME` for the directory containing `config.toml`. |
| Claude Code | `pdfLocal.claudePath` | `pdfLocal.claudeConfigDir` sets `CLAUDE_CONFIG_DIR` for the directory containing `settings.json`. |

Blank configuration directories let the CLIs use the extension host's environment. Without environment overrides, Codex uses `~/.codex/config.toml` and Claude uses `~/.claude/settings.json` and `~/.claude.json`. **Paper Copilot: Check Setup** shows the executable and user settings path resolved for each configured agent.

Choose **＋ Add Agent…** in the conversation to select a CLI type, name, optional executable, and optional configuration directory. Profiles can also be edited in VS Code's user or remote settings:

```json
{
  "pdfLocal.agents": [
    {
      "name": "uclaude",
      "type": "claude",
      "command": "~/.local/bin/claude",
      "claude_config_dir": "~/.claude-uni"
    },
    {
      "name": "work-codex",
      "type": "codex",
      "command": "codex",
      "codex_home": "~/.codex-work"
    }
  ]
}
```

For a custom agent, a blank executable uses the built-in agent's executable and a blank directory inherits the CLI environment. Use the same directory spelling as in the terminal, including symlink paths. Start a new session when changing a profile's account or session directory.

With a Claude agent selected, send `/help`, `/status`, or `/login` in Paper Chat. The result appears in the chat panel. For sign-in, open the official Claude authorization page and paste the code back into the sign-in card. The CLI uses the selected profile on the workspace host. Claude commands and skills supported in print mode can also be sent from the composer. Paper Chat's Claude sessions run in the paper project and appear in `claude --resume` and `/resume` in that folder.

Send `/remote-control` or `/rc` to connect the current Claude session. Choose **Open session** or open the session in the Claude mobile app. Keep the paper open in VS Code. Paper Chat shows messages from both devices and tracks the changes in the live project. The connection uses the model, effort, and permissions in effect when you connect. Choose **Disconnect** or send `/rc` again to continue locally.

While Claude is working, **Send now** passes your follow-up directly to the running session. **Enter** and the arrow button queue a separate task.

The revision prompt includes the current project path, the author's instruction, selected PDF text, source context, and available selection screenshots. It also requests the optional **SE-paper-revising** skill at `<agent-config>/skills/paper-review/SKILL.md`. Install the skill in the selected agent’s configuration directory to use it. The complete prompt template is in [src/agent.ts](../src/agent.ts).

Local CLIs use their own configured model providers. Extension orchestration and project history run locally. Provider requests follow the CLI's account and configuration.

## Rendering and navigation

Search for `pdfLocal.engine` in VS Code's workspace settings, or add
`"pdfLocal.engine": "xelatex"` (the default) or `"pdfLocal.engine": "pdflatex"`
to `.vscode/settings.json`. Reopen the paper after changing the setting.
Main-file `% !TeX program` and `% !TeX TS-program` directives take precedence.

- **XeLaTeX (default):** TeXpresso's modified XeTeX engine, `texpresso-xetex`, incrementally previews the working document, including unsaved edits. Complete builds use `latexmk -pdfxe` to resolve references and bibliographies.
- **pdfLaTeX:** Set `pdfLocal.engine` to `pdflatex` to build with `latexmk -pdf`. TeXpresso displays the resulting PDF and refreshes after saved source changes are rebuilt, preserving pdfLaTeX's layout.
- **Project engines:** Main-file engine directives can also select `lualatex`, which refreshes the compiled PDF after saving. Project `.latexmkrc` files are supported.
- **Compile errors** appear in the status bar with the source location when available. Click the error to open the log. The page indicator returns after a successful compilation.
- **Folding** uses the editor’s **Toggle Fold** command on LaTeX headings, paragraphs, and environments.
- **PDF → source:** Ctrl+click near rendered text. Cmd+click also works on macOS.
- **Source → PDF:** use **Go to PDF Location** in the TeX editor context menu.
- **Reading:** continuous pages with a 5 px gap, cropped horizontal whitespace, zoom, and fit-to-width.

Text that can be mapped to the current PDF receives review highlights. Edits to BibTeX, Markdown, code, invisible LaTeX commands, or removed text remain available in source diffs. Problems and Output expose compiler diagnostics.

Optional commands before `latexmk` can be configured as `pdfLocal.buildSteps`:

```json
{
  "pdfLocal.buildSteps": [
    { "command": "python3", "args": ["scripts/make_figures.py"] }
  ]
}
```

`${workspaceFolder}` resolves to the real project directory. An external `pdfLocal.texpressoPath` should point to a compatible patched headless build.

## Project data

Annotations, conversations, review patches, sparse undo backups, image attachments, and build caches live under your paper project's `.pdf-local-copilot/`. Add that directory to the paper's `.gitignore`:

```gitignore
.pdf-local-copilot/
```

The agent edits the real project files. Review backups retain old contents only for changed files. Approval history stores text patches and changed binary content. Git-ignored files and generated LaTeX outputs are filtered. See the [Chinese guide](guide.zh-CN.md#项目内存储与迁移) for the directory layout and migration behavior.

## Development and tests

See the [TeXpresso integration guide](texpresso.md) for the pinned engine revision, patches, and verification commands.

```sh
npm ci
npm run native:build
npm run check
npm test
npm run test:ui
```

The full suite includes real TeXpresso/TeX Live rendering, SyncTeX, bibliography builds, local history, undo, and deterministic CLI integration. UI tests launch VS Code with isolated user-data and extensions directories. The UI harness currently uses standard macOS VS Code and MacTeX paths. Screenshots are written to `output/playwright/`.

To test the packaged extension:

```sh
npm run package
PDF_COPILOT_VSIX=artifacts/paper-copilot-0.8.26-darwin-arm64.vsix npm run test:ui
```

### Publish a release

Push a tag matching the version in `package.json`, such as `v0.8.26`. The [release workflow](../.github/workflows/release.yml) checks TypeScript, builds all three packages, and runs the test suite on both Linux architectures. Once every target succeeds, it publishes the GitHub release, sends the packages to the VS Code Marketplace, and verifies the public downloads.

Put release notes in `docs/releases/<tag>.md`. Tags containing `-rc.` keep the release in draft for validation.

## Credits and licenses

- **[Papilot](https://github.com/PapilotAI/papilot)** inspired the PDF annotation → agent revision → review interaction. Thank you to the Papilot team for making the paper itself a useful place to express revision requests.
- **[TeXpresso](https://github.com/let-def/texpresso)** by let-def and its contributors supplies the incremental rendering engine. **[DominikPeters' TeXpresso fork](https://github.com/DominikPeters/texpresso/tree/vscode)** supplies the pinned headless/VS Code integration base.
- **[MuPDF](https://mupdf.com/)** supplies PDF rendering and text geometry, and **[jsdiff](https://github.com/kpdecker/jsdiff)** supplies source diff and patch operations.

Extension code and our native patch are under [MIT](../LICENSE). Native components and linked libraries retain their own licenses. See [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md), including Artifex's [licensing information](https://artifex.com/licensing).
