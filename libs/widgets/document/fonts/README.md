# Fonts

| Files | Family | Version | Source | License |
|---|---|---|---|---|
| `Inter-*.ttf` | Inter | 4.001 | npm `@expo-google-fonts/inter` 0.4.3 (Google Fonts v21) | SIL OFL 1.1, `Inter-OFL.txt` |
| `NotoSerif-*.ttf` | Noto Serif | 2.015, italics 2.013 | npm `@expo-google-fonts/noto-serif` 0.4.2 | SIL OFL 1.1, `NotoSerif-OFL.txt` |
| `JetBrainsMono-*.ttf` | JetBrains Mono | 2.211 | npm `@expo-google-fonts/jetbrains-mono` 0.4.1 | SIL OFL 1.1, `JetBrainsMono-OFL.txt` |

None of them has a reserved font name. They cover Latin, Greek and Cyrillic.

The files are subsets, made with fontTools 4.69.1. Hints are left out, because they make browsers round the widths of letters. Of the layout features only accents and kerning are kept, so that the browser and the PDF choose the same glyphs:

```bash
pyftsubset <file> --output-file=<name> \
  --unicodes="U+0020-007E,U+00A0-024F,U+0300-036F,U+0370-03FF,U+0400-052F,U+1E00-1EFF,U+2000-20CF,U+2100-22FF,U+2460-2473,U+2500-26A0,U+26A2-27BF" \
  --layout-features=ccmp,kern,mark,mkmk --no-hinting --notdef-outline --name-IDs=0,1,2,3,4,5,6,13,14
```
