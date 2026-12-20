# Third-party software

The native engine is built from [TeXpresso](https://github.com/let-def/texpresso)
and the [VS Code headless fork](https://github.com/DominikPeters/texpresso/tree/vscode),
revision `df8b0941ef19b36377014d18a9a264f3591280b1`.
TeXpresso's MIT license is copied to `native/TEXPRESSO-LICENSE` when built.
Its XeTeX engine includes the upstream notices in the source checkout.
The small patch in `scripts/texpresso-text-layer.patch` adds bounded character
geometry for text selection in this extension and is available under MIT.
The MIT patch in `scripts/texpresso-pdf-links.patch` exports PDF link and
destination metadata for reference hover previews.
The MIT patch in `scripts/texpresso-link-geometry.patch` extracts tight DVI link
regions from character geometry for individual citation-number hit testing.
The MIT patch in `scripts/texpresso-unicode.patch` restores Unicode text for XDV
ligature glyph names. The text-layer patch also exports individual selection
rectangles for the letters of a ligature.

Native builds link against libraries installed on the build host, including
MuPDF (AGPL-3.0-or-later or a commercial license), SDL2 (zlib), HarfBuzz (MIT),
FreeType (FTL/GPL), and ICU (Unicode license). Their licenses and sources are
available from their respective upstream projects and the host's package manager.
The release VSIX includes the patched TeXpresso executables. The [build guide](docs/texpresso.md) describes how to build them from the [upstream source](https://github.com/DominikPeters/texpresso/tree/df8b0941ef19b36377014d18a9a264f3591280b1) and the [patches and build scripts](https://github.com/wyxu95/pdf-local-copilot/tree/v0.8.25/scripts). The [GNU AGPL v3](docs/AGPL-3.0.txt) accompanies the native renderer. MuPDF source is available from [Artifex](https://mupdf.com/releases/) and [Ubuntu](https://launchpad.net/ubuntu/+source/mupdf).

The interaction design is inspired by [Papilot](https://github.com/PapilotAI/papilot).
This extension's TypeScript and webview are independently implemented.

Source diff and patch operations use [jsdiff](https://github.com/kpdecker/jsdiff)
under its BSD-3-Clause license. Its license is copied to `dist/JSdiff-LICENSE`
when the extension is built.

Screenshots in `docs/images/` use this repository's demo document and an isolated
VS Code test profile. Agent messages in those screenshots come from the
deterministic test CLI in `test/fake-codex.cjs`.
