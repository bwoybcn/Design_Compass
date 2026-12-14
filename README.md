# Design compass

A searchable, filterable explorer of 549 key points from *Designing University Assessment for a World with Artificial Intelligence* (Corbin, Nieminen, Tai, Walton and Bearman, eds, Routledge, 2027). It is built for educational developers and learning designers who are helping a colleague make an assessment hold up when students have generative AI.

**Live site:** https://bwoybcn.github.io/design_compass/

## What it does

- **Explore.** Search the points. Filter them by lens (pedagogic, technical, philosophical or practical), point type, audience, chapter or tag. You can also start from one of eight common situations. Every filtered view has its own link.
- **Point detail.** Each point shows the argument, verbatim quotes with page numbers, examples, sources and an in-practice note. You can move to the next or previous point, copy a citation, and link straight to the point.
- **Chapters.** Each chapter shows its central argument and how its points spread across the four lenses. It also lists the chapter's key concepts, frameworks and open questions.
- **Conversation board.** Pin points, describe the assessment and add notes. You can then copy the brief, download it as Markdown, print a handout, or copy a share link that carries the whole board.

There is no server, no build step, no tracking and no AI. Boards and filters stay in the visitor's browser.

## Files

| Path | What it is |
| --- | --- |
| `index.html`, `assets/` | The site (plain HTML, CSS and JavaScript) |
| `data/compass-data.js` | Shared data layer: `CompassData.load()` returns points, chapters, tags, search and citation helpers. It is reused by later tools. |
| `data/points.json` | The 549 points (one array, one record per line) |
| `data/book.json` | Book, section and chapter metadata |

### Optional AI hook

You can add an "Explain this for my context" button without changing `app.js`. Before `assets/app.js` loads, define:

```js
window.CompassAI = { available: () => true, explain: async (point, context) => '...' };
```

## Source and licence

The open-access edition of the book is licensed under [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/) ([doi.org/10.4324/9781003780700](https://doi.org/10.4324/9781003780700)). This site is an independent, non-commercial study aid. It is not affiliated with or endorsed by the editors, the authors, CRADLE or Routledge.

Titles, summaries, explanations and in-practice notes are paraphrases written for this tool, not the authors' text. Quotes are verbatim and short, and each one is attributed with its page number. Readers should cite the chapters, not this site.
