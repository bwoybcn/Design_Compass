# Design compass

A searchable, filterable explorer of 549 key points from *Designing University Assessment for a World with Artificial Intelligence* (Corbin, Nieminen, Tai, Walton and Bearman, eds, Routledge, 2027). It is built for educational developers and learning designers who are helping a colleague make an assessment hold up when students have generative AI.

**Live site:** https://bwoybcn.github.io/design_compass/

## What it does

- **Explore.** Search the points. Filter them by lens (pedagogic, technical, philosophical or practical), point type, audience, chapter or tag. You can also start from one of eight common situations. Every filtered view has its own link.
- **Point detail.** Each point shows the argument, verbatim quotes with page numbers, examples, sources and an in-practice note. You can move to the next or previous point, copy a citation, and link straight to the point.
- **Chapters.** Each chapter shows its central argument and how its points spread across the four lenses. It also lists the chapter's key concepts, frameworks and open questions.
- **Conversation board.** Pin points, describe the assessment and add notes. You can then copy the brief, download it as Markdown, print a handout, or copy a share link that carries the whole board.

- **Stress-test studio** (`studio/`). Describe one assessment and see how exposed it is to generative AI on six criteria drawn from the book. The studio then proposes a redesign side by side, with the reason, a caution and the book's points behind every change, and exports a brief for the academic. Cited points can be pinned straight to the board.

The explorer and the studio's scoring have no server, no build step, no tracking and no AI. Boards, filters and studio answers stay in the visitor's browser. The studio can optionally call Claude Opus 5.5 through the Cloudflare Worker in `worker/` to draft a student-facing brief; that panel only appears once `studio/config.js` names the Worker's URL.

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `assets/` | The site (plain HTML, CSS and JavaScript) |
| `data/compass-data.js` | Shared data layer: `CompassData.load()` returns points, chapters, tags, search and citation helpers. It is reused by later tools. |
| `data/points.json` | The 549 points (one array, one record per line) |
| `data/book.json` | Book, section and chapter metadata |
| `studio/` | The Stress-test studio. `model.js` holds the criteria, scoring rules and redesign moves with their cited point ids; `studio.js` is the page; `config.js` switches AI drafting on |
| `worker/` | Optional Cloudflare Worker that holds the Anthropic API key and calls Claude for the studio. See `worker/README.md` |

### Optional AI hook

You can add an "Explain this for my context" button without changing `app.js`. Before `assets/app.js` loads, define:

```js
window.CompassAI = { available: () => true, explain: async (point, context) => '...' };
```

## Source and licence

The open-access edition of the book is licensed under [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/) ([doi.org/10.4324/9781003780700](https://doi.org/10.4324/9781003780700)). This site is an independent, non-commercial study aid. It is not affiliated with or endorsed by the editors, the authors, CRADLE or Routledge.

Titles, summaries, explanations and in-practice notes are paraphrases written for this tool, not the authors' text. Quotes are verbatim and short, and each one is attributed with its page number. Readers should cite the chapters, not this site.
