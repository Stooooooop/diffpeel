# <img src="docs/assets/logo.svg" width="32" alt=""> DiffPeel

只改了一行，Git 却把整个文件都标成了修改？DiffPeel 能区分正文编辑和 CRLF/LF 换行变化，保留编辑后的正文，按原格式另存一份。

**[在线查看示例](https://stooooooop.github.io/diffpeel/?lang=zh)** · [English](README.md) · [离线 HTML][html] · [独立命令行版][cli] · [v1.0.0][release]

示例中，第 4 行的 `retries` 从 2 改成了 5，全部 8 行的行尾都从 CRLF 变成了 LF。点击「仅换行」，就能看到另外 7 行的正文没有变化。

[![DiffPeel 实际界面，展示合成样例 request.js 中的一行正文修改](https://github.com/Stooooooop/diffpeel/releases/latest/download/DiffPeel.png)](https://stooooooop.github.io/diffpeel/?lang=zh)

## 比较自己的文件

1. 打开在线示例，或下载 [DiffPeel.html][html] 用新版浏览器打开。无需安装或注册。
2. 选择「比较我的文件」。左侧放编辑前的可信副本，可以从备份或编辑器的本地历史中找。右侧放编辑后的文件。请直接使用文件，剪贴板可能转换换行符。
3. 查看「正文」和「全部」。空格、制表符和行尾空白都算正文。替换一行记作一删一增。`EOF` 表示末行没有换行符。
4. 确认要恢复原格式后，点击「另存修复副本」。新文件保留右侧正文，沿用左侧的换行符、字节顺序标记（BOM）和末尾换行设置。把新副本与编辑后的文件再比较一次，正文差异应为 **+0 / −0**。核对格式并通过项目测试后，再决定是否替换。

**文件受 Git 管理时，请先运行** `git ls-files --eol -- path/to/file`。若输出包含 `i/lf w/crlf attr/text eol=crlf`，说明索引中保存 LF，检出时使用 CRLF。这可能正是项目要求的格式。请先核对 `.gitattributes` 和 `core.autocrlf`。

## 试试边界情况

| 合成样例 | 预期结果 |
| --- | --- |
| [单行修改](https://stooooooop.github.io/diffpeel/?lang=zh&case=edit) | 正文 +1 / −1，7 行仅换行。修复副本与 [clean.after.txt](examples/clean.after.txt) 逐字节相同。 |
| [混合换行](https://stooooooop.github.io/diffpeel/?lang=zh&case=mixed) | 2 行仅换行，停用自动转换。 |
| [只有正文修改](https://stooooooop.github.io/diffpeel/?lang=zh&case=clean) | 正文 +1 / −1，格式没变，无需转换。 |
| [末尾少了换行](https://stooooooop.github.io/diffpeel/?lang=zh&case=eof) | `x` 后的 LF 被去掉，1 行仅换行，正文未变。 |
| [UTF-16LE](https://stooooooop.github.io/diffpeel/?lang=zh&case=utf16) | 修复副本保留 BOM、中文、表情和改后的版本号。 |

## 命令行

下载 [diffpeel.cjs][cli]，在下载目录下执行以下命令。需要 **Node.js 18 或更高版本**，无需安装第三方包。

```sh
node diffpeel.cjs --demo
node diffpeel.cjs --demo mixed --json
node diffpeel.cjs --help
```

默认示例输出的前两行为

```text
Text changes: +1 / -1
Line ending only: 7
```

把下面的文件路径换成自己的路径。只有最后一条命令需要 Git。

```sh
node diffpeel.cjs before.js after.js --out reviewed.js
node diffpeel.cjs after.js reviewed.js --json
node diffpeel.cjs --git path/to/tracked.js
```

- `--demo` 支持 `edit`（默认）、`mixed`、`clean`、`eof` 和 `utf16`。
- `--out` 仅在样例和双文件模式下创建副本。目标已存在时请换一个新文件名。输入应为普通文件，文件名以短横线开头时在输入参数前加 `--`。
- `--git` 只读，对比 Git 暂存区原始内容与工作区文件。暂存区可能已有修改，无法据此还原编辑前的工作区副本。若有合并冲突，请先解决。
- `--json` 适用于全部模式。只要比较完成，即使有差异也返回 0。出错或拒绝导出时返回 2，错误信息写入标准错误流。

## 从源码运行

```sh
git clone https://github.com/Stooooooop/diffpeel.git
cd diffpeel
node cli.js examples/edit.before.txt examples/edit.after.txt
node --test
node build.js
```

构建后会生成 `docs/index.html`、`dist/DiffPeel.html` 和 `dist/diffpeel.cjs`。打开构建生成的 HTML 即可使用浏览器界面。

## 限制与隐私

- 每个文件最多 **4 MiB、50,000 行**。支持带或不带 BOM 的 UTF-8，以及带 BOM 的 UTF-16LE/BE。出现 NUL 或解码错误时，请核对编码。如果差异过大，请截取两边对应的小段再比较。
- 最短逐行差异可能对重复行给出多种对齐方式。结果只能说明两个文件的差异，无法确定来源或判断修改是否有意。
- 任一侧混合换行、含独立 CR、编码发生变化、文件首尾有歧义或无需修复时，界面都会隐藏另存修复副本的按钮。独立 CR 计入正文，请人工核对。
- 比较在本机完成。网页不上传文件、不做访问统计、不保存历史。「保存报告」和 `--json` 都不包含路径、文件名或正文。修复副本包含完整的编辑后正文。处理敏感文件时建议使用离线 HTML。

[![DiffPeel 封面](docs/assets/cover.jpg)](https://stooooooop.github.io/diffpeel/?lang=zh)

[参与贡献](CONTRIBUTING.md) · [反馈问题](https://github.com/Stooooooop/diffpeel/issues/new/choose) · [自动测试](https://github.com/Stooooooop/diffpeel/actions/workflows/ci.yml) · [MIT 许可证](LICENSE)

[html]: https://github.com/Stooooooop/diffpeel/releases/latest/download/DiffPeel.html
[cli]: https://github.com/Stooooooop/diffpeel/releases/latest/download/diffpeel.cjs
[release]: https://github.com/Stooooooop/diffpeel/releases/tag/v1.0.0
