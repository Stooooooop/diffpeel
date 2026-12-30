# <img src="docs/assets/logo.svg" width="32" alt=""> DiffPeel

Changed one line and Git highlights the whole file? DiffPeel separates text edits from CRLF/LF changes and saves a copy with your edits in the original format.

**[Try the live diff](https://stooooooop.github.io/diffpeel/)** · [简体中文](README.zh-CN.md) · [Offline HTML][html] · [Standalone CLI][cli] · [v1.0.0][release]

In the sample, line 4 changes `retries` from 2 to 5. All eight lines switch from CRLF to LF. Select **Endings only** to see the seven lines whose text stayed the same.

[![DiffPeel showing the actual one-line edit in the synthetic request.js sample](https://github.com/Stooooooop/diffpeel/releases/latest/download/DiffPeel.png)](https://stooooooop.github.io/diffpeel/)

## Compare your files

1. Open the demo or download [DiffPeel.html][html] and open it in a recent browser. No installation or account required.
2. Choose **Compare my files**. Drop a trusted pre-edit copy from a backup or your editor’s local history on the left and the edited file on the right. Use files directly. The clipboard can change line endings.
3. Review **Text edits** and **All lines**. Spaces, tabs and trailing whitespace count as text. A replacement counts as one deletion and one addition. `EOF` means the final line has no newline.
4. If the original format is the one you want, choose **Save fixed copy**. The new file keeps the right side’s text and restores the left side’s line endings, byte order mark (BOM) and final newline setting. Compare the new copy with the edited file. Expect **+0 / −0** text edits. Check the format and run your tests before replacing anything.

**Working in Git?** Check `git ls-files --eol -- path/to/file` first. A result like `i/lf w/crlf attr/text eol=crlf` can be intentional. Git stores LF in the index and checks out CRLF. Review `.gitattributes` and `core.autocrlf` before converting.

## Try the edge cases

| Synthetic sample | Expected result |
| --- | --- |
| [One edit](https://stooooooop.github.io/diffpeel/?case=edit) | +1 / −1, seven ending-only lines. The fixed copy matches [clean.after.txt](examples/clean.after.txt) byte for byte. |
| [Mixed endings](https://stooooooop.github.io/diffpeel/?case=mixed) | Two ending-only lines. Automatic conversion is disabled. |
| [Text only](https://stooooooop.github.io/diffpeel/?case=clean) | +1 / −1 with no format change. Keep the edit as is. |
| [Missing final newline](https://stooooooop.github.io/diffpeel/?case=eof) | `x` loses its final LF. One ending-only line, no text edits. |
| [UTF-16LE](https://stooooooop.github.io/diffpeel/?case=utf16) | The copy keeps the BOM, Chinese text, emoji and edited version number. |

## Command line

Download [diffpeel.cjs][cli]. Run these commands from the download directory with **Node.js 18+**. No packages required.

```sh
node diffpeel.cjs --demo
node diffpeel.cjs --demo mixed --json
node diffpeel.cjs --help
```

The first two lines of the default example are

```text
Text changes: +1 / -1
Line ending only: 7
```

Replace the example paths below with your own. Only the last command needs Git.

```sh
node diffpeel.cjs before.js after.js --out reviewed.js
node diffpeel.cjs after.js reviewed.js --json
node diffpeel.cjs --git path/to/tracked.js
```

- `--demo` accepts `edit` (default), `mixed`, `clean`, `eof` and `utf16`.
- `--out` creates a new file in demo or two-file mode. Choose a fresh name if it already exists. Use regular files and put `--` before input names starting with a dash.
- `--git` is read-only. It compares the raw staged blob with the working file. The index may already contain staged edits and cannot reconstruct a previous working copy. Resolve merge conflicts first.
- `--json` works in all modes. A completed comparison exits with 0 even if changes exist. Errors and refused exports exit with 2 and send diagnostics to stderr.

## From source

```sh
git clone https://github.com/Stooooooop/diffpeel.git
cd diffpeel
node cli.js examples/edit.before.txt examples/edit.after.txt
node --test
node build.js
```

The build generates `docs/index.html`, `dist/DiffPeel.html` and `dist/diffpeel.cjs`. Open the built HTML to use the browser interface.

## Limits and privacy

- Each file can contain up to **4 MiB and 50,000 lines**. Use UTF-8 with or without a BOM, or UTF-16LE/BE with a BOM. Check the encoding if you see a NUL or decoding error. For very large differences, compare smaller matching sections.
- The shortest line diff can align repeated lines in several ways. Counts describe the two inputs. They cannot tell you which editor made a change or whether it was intentional.
- The copy button is hidden for mixed endings, standalone CR characters, encoding changes, ambiguous file boundaries or when no format repair is needed. A lone CR counts as text. Review these cases manually.
- Comparison runs locally. The page has no uploads, analytics or saved history. **Save report** and `--json` omit paths, filenames and source text. A fixed copy contains the full edited text. Use the offline HTML for sensitive files.

[![DiffPeel cover](docs/assets/cover.jpg)](https://stooooooop.github.io/diffpeel/)

[Contributing](CONTRIBUTING.md) · [Report a problem](https://github.com/Stooooooop/diffpeel/issues/new/choose) · [CI](https://github.com/Stooooooop/diffpeel/actions/workflows/ci.yml) · [MIT](LICENSE)

[html]: https://github.com/Stooooooop/diffpeel/releases/latest/download/DiffPeel.html
[cli]: https://github.com/Stooooooop/diffpeel/releases/latest/download/diffpeel.cjs
[release]: https://github.com/Stooooooop/diffpeel/releases/tag/v1.0.0
