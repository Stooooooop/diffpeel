Compare a noisy diff locally. DiffPeel separates text edits, CRLF and LF changes, BOM differences and missing final newlines.

- **DiffPeel.html** opens directly in a modern browser, even offline. Start with the built-in example or choose two files.
- **diffpeel.cjs** runs with Node 18 or later. Try `node diffpeel.cjs --demo` or `node diffpeel.cjs --git FILE`.
- The PNG files show the actual desktop and mobile layouts with synthetic data. SHA256SUMS.txt covers the two runnable files.

Export writes a separate copy. Review the original format first. Git mode is read-only. Mixed endings, lone CR and encoding changes require manual review.

[Online demo](https://stooooooop.github.io/diffpeel/) · [简体中文](https://github.com/Stooooooop/diffpeel/blob/main/README.zh-CN.md)
