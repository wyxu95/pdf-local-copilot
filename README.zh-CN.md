# Paper Copilot

[VS Code 扩展市场](https://marketplace.visualstudio.com/items?itemName=wyxu95.paper-copilot) · [English](README.md) · [使用指南](docs/guide.zh-CN.md) · [版本下载](https://github.com/wyxu95/pdf-local-copilot/releases/latest)

在 PDF 上选中段落或框选图表，让 **Codex** 或 **Claude Code** 修改 LaTeX 源码。在 VS Code 里对照源码差异和 [TeXpresso](https://github.com/let-def/texpresso) 实时预览，逐处审阅修改。

![对照 LaTeX 源码差异、PDF 高亮和论文对话审阅修改](docs/images/review.png)

## 安装

准备 VS Code 1.96+、Git、TeX Live 或 MacTeX（含 `latexmk` 和 SyncTeX），并登录 Codex CLI 或 Claude Code。

在论文项目所在的主机上安装插件和[原生依赖](docs/guide.md#prerequisites)。支持 Apple Silicon Mac 和 Ubuntu 24.04（x64 或 ARM64）。Windows 用户可通过 [WSL2 或 Remote SSH](docs/windows-remote.md) 使用。

## 快速上手

1. 打开项目文件夹和主 `.tex` 文件，依次运行 **Paper Copilot: Check Setup** 和 **Paper Copilot: Open Paper**。
2. 在 PDF 中选中文字，点击 **Add Annotation**，写下“精简这段话，保留两处引用”，再点 **Send Task**。
3. 在 **Current Changes** 中查看源码差异。点击 PDF 上的修改标记，逐处接受、拒绝或继续追问。

代理会直接修改项目文件。把 `.pdf-local-copilot/` 加入 `.gitignore`，让 Git 忽略批注、对话和审阅记录。

[代理设置](docs/guide.zh-CN.md#代理设置) · [源码构建](docs/guide.md#build-a-vsix) · [致谢](docs/guide.zh-CN.md#致谢)
