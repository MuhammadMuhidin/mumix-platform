# Storefront fonts

Unmodified variable TrueType font binaries from the upstream [Google Fonts repository](https://github.com/google/fonts), licensed under SIL Open Font License 1.1. The accompanying OFL notices are retained verbatim.

| Local file | Upstream path | Git blob SHA |
| --- | --- | --- |
| dm-sans-variable.ttf | ofl/dmsans/DMSans[opsz,wght].ttf | c672f98060af9b2c85fca704ebd5ad9a8717c1df |
| lora-variable.ttf | ofl/lora/Lora[wght].ttf | ee1914c3746140523de2940d267ec2215bd85d5b |
| lora-italic-variable.ttf | ofl/lora/Lora-Italic[wght].ttf | e973ccf7e5c69a831090c729a0dc2c592f42f4cc |

The fonts are bundled by next/font/local. No font download is required during a production build or at runtime. The regression test verifies the vendored font blobs; update the expected hashes if intentionally upgrading them.
