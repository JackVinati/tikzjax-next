# Changelog

What changed in each release, newest first. The release workflow puts a version's section at the
top of its notes on GitHub, and will not publish a version that has none.

## 0.4.0-beta.1 — 2026-12-11

Four things on the list of known limitations are gone from it. Some diagrams are compiled once more
after the update, the next time they are shown: those with a picture inside a picture, a matrix, a
`tikzcd` or a `forest` that draws or fills something, a plot's legend or error bars, a reaction scheme,
chemfig's lone pairs, the `spy` library or a pattern. The others come from the cache as before.

- A picture inside a picture is drawn with its lines. In the text of a node only its text and its fills
  were there, and in a matrix nothing that had no colour of its own. That was behind several things:
  - the molecules of a chemfig reaction scheme (`\schemestart`), and of a `\chemfig` in a node, had no
    bonds;
  - `for tree={draw}` drew no frames in a `forest`, and neither did `nodes={draw}` in a matrix or in the
    cells of a `tikzcd`;
  - a `tikzcd`, a circuit or a plot in a node lost its arrows, its wires or its axes;
  - a plot's error bars had no caps, and a black line no sample in the legend;
  - chemfig's lone pairs drawn as lines were missing, and so were the lines in a `\spy` glass.
- What a matrix draws takes the matrix's colours: `\matrix[red]` filled its shapes in black.
- `patterns` and `patterns.meta` work, in a PDF export and in a saved SVG too. A shape filled with a
  pattern was left empty, and so were the hatched blobs of tikz-feynhand.
- `\mathfrak` and `\mathscr` work, in bold too for `\mathfrak`, and so do the Euler script letters of
  `euscript` and `eucal`, which are new in the plugin. A diagram with one of them failed.
- A copied, saved or finalized SVG has its outermost lines whole. Half their width was cut off at the
  edge.
- A diagram compiled again after an update no longer comes back as the previous plugin drew it, for those
  who still have that plugin's cache.
- The card for a diagram with a font the plugin cannot draw says so. It took the sentence for the name of
  a missing file, and read "The font … is not supported by the SVG converter. is not bundled with this
  TeX engine".
- Finalize leaves a diagram as it is when its TeX has both `%%` and `--!>` in it. It kept the source in
  an HTML comment, which Reading view ends at a `--!>` too, and showed the rest of the TeX as text. A
  note with one finalized by 0.3.0 is repaired by un-finalizing it.

## 0.3.0 — 2026-12-11

Some diagrams are compiled once more after the update, the next time they are shown:

- those that use circuitikz, chemfig, siunitx or mathtools, whose new versions draw some things
  differently;
- those with something else that does: `aligned` and its like ending in `\\`, a list or a paragraph in
  a table cell of a given width, an `svg.path`, an xor gate, a number such as `2e-5`, `set layers`, a
  linear regression, `\textsuperscript` or `\textsubscript`;
- those that were drawn after an error, which TeX Live 2026 may not make;
- those under a preamble file with Windows line endings.

The others come from the cache as before.

- Every library in the plugin is up to date. The packages and the TikZ and pgfplots libraries are the
  ones TeX Live 2026 had on 9 December 2026, where they were TeX Live 2023's: LaTeX of November 2026,
  pgf and TikZ 3.1.12, pgfplots 1.18.3, circuitikz 1.8.7, chemfig 1.84, siunitx 3.6.8, amsmath 2.18,
  mathtools 1.32 and the rest. The JavaScript libraries in `main.js` are at their latest release too.
- I drew the examples of the packages' own manuals with the old engine and the new one, 5,665 of them:
  every one that drew before still does, 128 more do now, and those of pgf and pgfplots look the same.
- Some things are drawn right that were not: an xor gate with three inputs, an icon pasted from
  Inkscape with `svg.path` after its first closed shape, a function with a factor such as `2e-5`, which
  came out as a flat line.
- siunitx keeps the sign of an angle with no degrees: `\ang{-0;1;}` is −1′, where it was 0°1′.
- The pgfplots libraries `colorbrewer` and `colortol` work, which stopped with "I did not find the tikz
  library" before, and `dateplot` can be loaded with `\usetikzlibrary` too.
- Finalize works for a diagram with `%%` in its TeX, such as a `%% axes` comment. Reading view took
  that `%%` for the end of the comment Finalize keeps the source in, and showed the rest of the TeX as
  text. Such a diagram's source is now kept in an HTML comment, `<!-- … -->`, and a note finalized
  before is repaired by un-finalizing and finalizing it again. A diagram whose TeX has both `%%` and
  `-->` is left as it is, and a fence that is never closed no longer stops Finalize for the whole note.
  Versions up to 0.2.7 cannot un-finalize a diagram kept in an HTML comment, so update the plugin on
  every device that edits the note.
- A finalized diagram no longer shows twice in Live Preview, as its attachment and drawn again from
  the source under it. A line says whose source it is, and nothing is compiled. The diagram is drawn
  again when the comment around its source goes, or its attachment does.
- A preamble file saved with Windows line endings is read as any other. expl3 code in one could fail
  with "Argument of \… has an extra }", or add spaces. Diagrams that use such a file are compiled
  once more.
- `main.js` is 4.8 MB, where it was 10.4 MB, so Obsidian Sync Standard copies it: that plan does not
  copy a file over 5 MB, and left other devices with the new version's number and the old version's
  code. What went is hyphenation patterns for Greek, which nothing in the plugin could use, and the
  rest of TeX's memory is packed in an order that compresses to 60%. The engine starts in 33 ms in
  Chromium on a desktop, where it took 48, and on my iPhone in 39 where it took 54. Without
  JavaScript's JIT, which iOS Lockdown Mode turns off, it starts later: 70 ms on the desktop, where it
  took 54.
- The first diagram with a given preamble takes up to 4 ms more if it is small, and up to 12% more if
  it loads packages, as the newer ones are larger. The ones after it, which start from the saved
  preamble, take about as long as before.

## 0.2.7 — 2026-12-10

No diagram that drew without an error draws differently, and none of those is compiled again after
the update.

- Two more LaTeX packages: `xargs`, for commands with several optional arguments, which packages
  such as `stanli` are built on, and `verbatim`. A diagram that was drawn without a package, with
  "LaTeX Error: File `xargs.sty' not found" under it, is compiled again the next time it is shown,
  now and after any later update of the TeX engine.
  Contributed by zCri in [pull request #24](https://github.com/JackVinati/tikzjax-next/pull/24).

## 0.2.6 — 2026-12-09

No diagram draws differently, and none is compiled again after the update.

- Every TeX font is in `styles.css` now. Most of them used to be added to each window while the
  plugin ran, in a way the community store's newer rules do not allow. `styles.css` grows from
  0.2 MB to 2.1 MB and `main.js` shrinks from 12.2 MB to 10.4 MB, so an install downloads about the
  same; reading the larger `styles.css` adds about 10 ms to a launch on a computer.
- A diagram copied or saved as SVG, or finalized, embeds every font it uses.
  The most common ones, such as the roman and math italic of `cmr10` and `cmmi10`, were left out, so
  outside Obsidian their text was drawn in another font.
- In a pop-out window, the zoom view checks the diagram it zooms the way Obsidian checks elements
  across windows.

## 0.2.5 — 2026-12-09

No diagram this plugin compiled draws differently, and none is compiled again after the update.

- Diagrams taken from the original TikZJax plugin's cache show their symbols right. That plugin
  stored characters at different codes from the ones this plugin's fonts use, so θ showed as µ, ′ as
  0, Ω as ¬ and the minus sign as ¡, while letters and digits looked right. The codes are now moved
  when a diagram is read from that cache, and the diagrams already taken from it are repaired the
  next time they are shown, from the cache, without compiling; their frame is measured again then,
  since the right symbols can be wider or reach lower than the wrong ones. Reported in
  [issue #15](https://github.com/JackVinati/tikzjax-next/issues/15) and
  [issue #16](https://github.com/JackVinati/tikzjax-next/issues/16).

## 0.2.4 — 2026-12-09

No diagram that drew before draws differently, and none is compiled again after the update.

- A tikz-cd diagram with an empty cell, such as `A & & B`, is drawn. It failed with "The diagram
  could not be made safe to show" and "Opening and ending tag mismatch". Writing `{}` in the cell
  is no longer needed. Reported in [issue #17](https://github.com/JackVinati/tikzjax-next/issues/17).
- A block with more than one picture in it, two `\chemfig`s or two tikzpictures, is drawn as one
  diagram, the pictures side by side in the order they come, where it failed with the same card.
- A block that draws nothing, such as `\usepackage{chemfig}` over an empty document, says "TeX ran
  successfully but produced no diagram". It said that a file pgf had only looked for was not
  bundled, `tikzlibraryarrows.meta.code.tex`. A file TeX did go on to read and did not find is
  still named. Reported in [issue #12](https://github.com/JackVinati/tikzjax-next/issues/12).

## 0.2.3 — 2026-10-19

No diagram draws differently, and none is compiled again after the update.

- A diagram with clipping in it is framed by what shows. A pgfplots curve that runs past its axis,
  such as `x^2` over `domain=-8:8` in an axis that stops at 8, is clipped at the axis, but the
  plugin framed the whole curve, so the diagram had a large empty space above or below it: 1,284 pt
  tall for an axis of 295. Shadings had an empty margin round them for the same reason. Diagrams
  without clipping are framed as before. Reported in
  [discussion #4](https://github.com/JackVinati/tikzjax-next/discussions/4).
- Diagrams already cached get the new frame the first time they are shown, from the cache.

## 0.2.2 — 2026-10-16

No diagram draws differently, and every diagram 0.2.1 cached is shown from the cache.

- The plugin's settings are in Obsidian's settings search, from Obsidian 1.13 on: searching for
  "saved preambles", for instance, finds the row in TikZJax Next's tab. The tab has the same rows as
  before, under the same headings. Below 1.13 it is drawn as in 0.2.1.
- Clear, under Cache, counts the cached diagrams again in place once it has emptied the cache, where
  it drew the whole tab again. From Obsidian 1.13 on its button is painted the way Obsidian paints
  its own buttons that delete something.
- Printing and exporting to PDF give the same black-on-white diagrams as before, without
  `!important` in the plugin's styles. A CSS snippet that sets `--tikz-ink` or `--tikz-paper` now
  applies in print as well; put it inside `@media screen` to keep print black on white.
- With Obsidian Sync Standard carrying installed plugins, this is the first update that 0.2.1 can
  tell was only half carried: a device left with 0.2.1's `main.js` and this release's
  `manifest.json` says so once, with what to do.
  [The README](https://github.com/JackVinati/tikzjax-next#out-of-step) says the same.

## 0.2.1 — 2026-10-15

The figures below were measured on my Windows desktop, in headless Chromium, the browser engine of
Obsidian's desktop app, and WebKit, the browser engine of the iPhone and iPad, through Playwright
rather than in Obsidian; where they compare with 0.2.0, it is 0.2.0 as released. None of them is
from a phone.

- Updating from 0.2.0 compiles again only the diagrams that contain a character the engine has no
  font for, such as Chinese, Greek or Cyrillic, so that their labels show it, and the diagrams under
  a preamble file that ends with a comment and no newline (below). Every other diagram 0.2.0 cached
  is shown from the cache. Updating from 0.1.x compiles every cached diagram once more, the next
  time it is shown, as 0.2.0 did. From this release on the cache is tied to what the engine draws
  rather than to the exact build of it, so a release that only makes the engine faster no longer
  compiles every cached diagram again; one that changes what diagrams look like still does, and says
  so here.
- A diagram that is not cached goes to the engine as soon as it comes into view. 0.2.0 made each one
  wait first, 300 ms on a computer and half a second on a phone, also when you had just opened the
  note. Only a diagram in a note you are typing in still waits for you to pause, so that it compiles
  once per pause and not at every keystroke. An edit that leaves a diagram as the note already
  showed it does not count as typing: once a session, as it first shows a code block, Obsidian makes
  such an edit to every open note without changing its text, and the diagrams Live Preview draws
  again just after it go to the engine at once. The TeX engine also starts as soon as a diagram
  turns out not to be cached, while the diagram is still on its way into view; it still never starts
  when every diagram shown is cached.
- Diagrams that come into view together go to the engine from the top of the note down, so the
  first one you see is the first drawn, also while the engine is still starting: a diagram waiting
  for the engine gives its turn to one higher in the note. When a note has more new diagrams than
  the queue keeps, 16 on a phone or tablet and 64 on a computer, the "Render diagram" button goes to
  the ones the plugin met last, which, as a note opens, are the lowest in it.
- TeX takes about a third less time. Over the 37 test diagrams 0.2.0 was released with, the fastest
  of seven runs each, TeX's time went from 2,827 to 1,850 ms in Chromium and from 4,210 to 2,772 ms
  in WebKit, and each diagram took 29% to 63% less in Chromium and 25% to 54% less in WebKit. The
  engine is compiled so that TeX keeps the values it works on where the processor reaches them
  directly, rather than in its memory; it is optimised with a newer binaryen; and its calls into the
  plugin, for every line and character TeX reads or prints, no longer make new arrays each time.
  Every test diagram 0.2.0 had draws as it did then, byte for byte; what draws differently is labels
  in other scripts and the two fixes below.
- The engine starts in a third of the time: 54 ms instead of 162 in Chromium and 57 instead of 152
  in WebKit, medians of seven starts. The plugin hands the engine its files when it starts it,
  instead of carrying them inside the engine's own code, and the engine unpacks them with the
  system's own decompression where there is one, from iOS 16.4 on.
- Saved preambles. A diagram whose preamble an earlier diagram has already compiled, with the same
  packages, libraries and preamble text, starts where that one stood once its `\begin{document}` was
  done, and TeX compiles only its body. That is every diagram after the first with the same
  preamble, the blocks of a note that are only a `tikzpicture` among them, and a diagram you are
  typing in, each time it compiles again. Drawn a second time in a row, circuitikz took 64 ms of TeX
  in Chromium, siunitx 10 and plain TikZ 4, where 0.2.0 took 314, 133 and 18, and the 37 test
  diagrams 752 ms where 0.2.0 took 2,827. The first diagram of each preamble pays for saving it, 11
  to 13 ms in Chromium, and about a tenth of a second without the JIT. A diagram drawn this way is
  the same, byte for byte, as one drawn from the start, and every release checks that for every test
  diagram and for 33 cases written to break it. An engine keeps up to 32 MB of saved preambles on a
  computer, and 12 MB on a phone or tablet or on a computer that reports less than 8 GB of memory.
- Saved preambles are also kept in this device's own storage, in Obsidian's IndexedDB beside the
  diagram cache, never in the vault, so they are not synced with it. After the engine has stopped,
  after Obsidian restarts, or on a phone after the app was in the background, a diagram whose
  preamble is stored starts from it instead of loading its packages again. In WebKit with a phone's
  budgets, the first diagram after a fresh start of the browser, the engine's start included, took
  223 ms for circuitikz from its stored preamble where compiling the preamble took 426, and 153 for
  pgfplotstable where it took 358. Up to 64 MB are kept for each vault on a computer, and 16 MB on a
  phone or tablet or on a computer that reports less than 8 GB of memory, the preamble used least
  recently going first. A preamble the engine has no room left to keep is still saved once to be
  stored. Clearing the diagram cache deletes them too, which is the way to remove them
  from a device before uninstalling the plugin, since Obsidian does not tell a plugin it is being
  removed. [The README](https://github.com/JackVinati/tikzjax-next#stored-preambles) says what a
  stored preamble holds.
- Labels in Chinese, Japanese, Korean, Greek, Cyrillic, Arabic, Hebrew, Thai, Devanagari, IPA and
  emoji are drawn. The engine has no fonts for them, so TeX sets each character as a box one em wide
  and the plugin writes the character over it in your system's sans-serif font; nodes and arrows are
  placed around it as around any other text. 0.2.0 left each one out with "Unicode character … not
  set up for use with LaTeX". `¥` `¢` `‰` `½` `№` typed in a label, which made the whole diagram
  fail, are drawn the same way. In a `text width` node or a `\parbox` the text wraps: Chinese and
  Japanese between characters, though never before closing punctuation, and other scripts where a
  space is typed. Names in these scripts, of nodes, coordinates, styles, colours and `\label`s, work
  as they did in 0.2.0, and the pre-flight check no longer warns about any of these characters.
  [The README](https://github.com/JackVinati/tikzjax-next#known-limitations) lists what text drawn
  this way cannot do. Contributed by RepentStar in
  [pull request #2](https://github.com/JackVinati/tikzjax-next/pull/2).
- The diagnostics view times each diagram from coming into view to drawn in the note, with every
  wait on the way, and of a diagram that waited for you to pause typing, which change to its note
  made it wait, or why a change did not; says how many times the engine started, how long each start
  took and why it stopped; says of each diagram whether it started from a saved or stored preamble,
  and where a preamble meant for storage went; and says whether TeX seems to run with the JIT
  compiler. Its Copy button copies all of it as text for a bug report: the plugin and Obsidian
  versions, the kind of device, what its WebView supports, the engine and every step's time, without
  your diagrams' code, their error messages or the names of your notes. Where the device does not
  let the plugin copy, the text is shown, to copy by hand.
- On a computer, two diagrams compile at once when several new ones are waiting, each in an engine
  of its own. Handed a note of 37 new diagrams at once, two engines drew them in 46 to 47% less time
  than one, in Chromium and in WebKit; a note you scroll through one diagram at a time gains less.
  The second engine starts only while diagrams wait, stops with the first, and took about 100 MiB
  more at the peak in Chromium. If it cannot start, the first carries on alone. Phones and tablets
  keep one engine, and so does a computer that reports less than 8 GB of memory.
- Two new settings: Second engine, on a computer, turns the second engine off; Saved preambles turns
  saved preambles off, on any device, and deletes the stored ones, should a diagram ever draw
  differently from one. Please report the diagram if one does.
- Without the JIT compiler, as with Lockdown Mode on an iPhone or iPad, TeX runs twenty to thirty
  times slower. The diagnostics view says whether TeX seems to run with the JIT: "on (probably)",
  "off (probably)" or "unclear". On an iPhone or iPad where two engine starts of a session have
  found it off, a notice says once that Lockdown Mode, if it is on, is the likely cause and how to
  exclude Obsidian from it. So that a phone that is only slow, in Low Power Mode or hot, is not
  taken for one without the JIT, the engine weighs its test against the rest of its own start, and
  takes it again a second later. Where Lockdown Mode turns WebAssembly off altogether, as it does on
  some versions of iOS, the diagram's card says so, where it said to close other apps.
- When the `main.js` a device runs is not the version its `manifest.json` says, the plugin says so
  once, with how to put it right, and the diagnostics view shows both versions. Obsidian Sync
  Standard can leave a plugin like this when it carries installed plugins: it copies the new
  `manifest.json` and not `main.js`, which is over its 5 MB limit. A `main.js` older than this
  release cannot tell, so the first update this catches is the one after 0.2.1;
  [the README](https://github.com/JackVinati/tikzjax-next#out-of-step) says what to do until then.
- The engine keeps one block of memory and, before each diagram, puts back only what the diagram
  before it changed, where 0.2.0 took a new 156 MiB block for every diagram and left the old ones
  for the browser to free when it got round to it. Over a run of 85 diagrams, the most memory the
  page had in use at once went from 318 to 278 MiB in Chromium and from 643 to 453 MiB in WebKit,
  medians of five runs. Right after the last diagram, with the engine waiting for the next, WebKit
  held more than with 0.2.0, 405 MiB against 226, because the engine keeps its memory and its saved
  preambles until it stops. On a phone it now stops after 15 seconds without a diagram, where 0.2.0
  waited 30.
- A preamble file that ends with a comment and no newline after it, as some editors save one, no
  longer swallows the `\begin{document}` the plugin writes after it, which made every diagram under
  it draw "Missing \begin{document}" instead of itself.
- A diagram that writes a file named like the metrics of a font the engine bundles, such as
  `eufm10.tfm`, no longer writes into that font for every diagram after it until the engine stops.
- A line longer than TeX's buffer of 300,000 bytes, such as thousands of definitions written on one
  line, fails with "TeX cannot read a line longer than its buffer of 300,000 bytes.", where 0.2.0
  said "TeX nested deeper than the engine's stack allows.". Written a line each, the same
  definitions draw.
- This release's engine leaves TeX less room to nest in Chromium: 1,621 `\number` nested inside each
  other still draw where 0.2.0's engine drew 2,344, and 19,950 in WebKit, where it drew 20,049 to
  21,281. Something nested deeper fails with "TeX nested deeper than the engine's stack allows.", as
  it did past the old limit. The deepest real diagrams tried draw as before: a `forest` tree 80
  levels deep, 4,000 groups inside each other and a plot of 2,000 coordinates, which are now among
  the diagrams every release is tested with. Neither an iPhone nor an Android device has been
  measured.

## 0.2.0 — 2026-10-13

- After updating, every cached diagram is compiled once more, the next time it is shown: the
  engine's id is part of the cache key, and it changed. Diagrams that rendered before come out the
  same, byte for byte, apart from the changes below.
- TeX runs in a little over half the time: over the 26 diagrams 0.1.5 was tested with, its time went
  from 4.6 s to 2.5 s, measured in Node, which runs JavaScript and WebAssembly with the same
  engine as Obsidian on the desktop. The engine no longer carries asyncify, machinery in every
  function that 0.1.5 no longer used and still paid for, and TeX looks up its macros in a table
  spread wider, with shorter searches.
- The TeX engine starts about three times as fast and needs far less memory. Most of its 156 MiB
  starting image is zeros, and now only the rest ships, is unpacked when the engine starts, and is
  copied into each compile. Measured on a Windows desktop in Node 22, whose JavaScript engine (V8)
  is the one Obsidian's desktop app runs: starting 529 → 161 ms, buffers held once started 157.5 →
  23.5 MiB, the most memory the process took over five compiles 703 → 168 MiB, and each compile
  about 20 ms quicker to set up. With both changes, a small diagram compiles in 27 ms where it took
  61, once the engine is running. Nothing has been measured on an iPhone or iPad yet.
- A diagram on which TeX gives up, with "TeX capacity exceeded" from a macro that never stops
  expanding, an emergency stop, or a hundred errors, now fails at once with TeX's message, instead of
  waiting out its time budget and being reported as too slow. That includes a `\usepgfplotslibrary`
  the engine does not have. A diagram that switches TeX to `\batchmode`, which keeps TeX's messages
  off the terminal, gets its error from TeX's transcript file instead of "TeX produced no output",
  and a page TeX shipped before giving up is still drawn. Something nested a few thousand deep can
  run out of the engine's own stack before TeX reaches a limit of its own; that is now reported as
  TeX running out of room instead of "TeX produced no output", though TeX says nothing about it and
  a page it shipped before is lost.
- `~` is a non-breaking space, as in LaTeX. Until now every `~` in a diagram gave three TeX errors
  and drew a stray tilde before its space, because the engine lacked the `\ifincsname` primitive
  LaTeX's `~` asks for. A node with `Fig.~1` now comes out as TeX Live's own `latex` sets it.
- Accented letters work where LaTeX makes a name of them: in a node or coordinate name, a style
  name, a `\label` key and its `\ref`, and an `\edef`. With `\ifincsname` LaTeX loads its current
  UTF-8 support instead of the one from before 2019, under which each of these gave "Missing
  \endcsname inserted" or a run of other errors. Most such diagrams failed; one with an accented
  `\label` was drawn with the errors, and now comes out without them, and so differently.
- A diagram that loads a package the engine does not have is drawn without it, as LaTeX goes on
  when you press Return at its prompt, and LaTeX's "File `x.sty' not found" is shown on the
  diagram. Until now the engine told LaTeX that every file existed and read a missing one as empty,
  so nothing said which package was missing, and anything it defines failed further down as an
  undefined control sequence. A diagram that loads a package it never uses, such as `inputenc` or
  `amsthm`, is drawn as before, with that message on it. An `\input` of a file the engine does not
  have now stops the diagram at once, with LaTeX's message, where it used to be read as an empty
  file.
- `pgfplotstable` loads, as the README has said it does. Only its `.sty` was bundled, and that
  reads two files that were not, so a diagram that loaded it never finished.
- The diagnostics view shows, under each diagram compiled, where its time went: waiting for other
  diagrams, waiting for the engine to start, setting up TeX's memory, TeX itself, turning TeX's
  output into SVG, and preparing that SVG for the note.

## 0.1.5 — 2026-10-13

- After updating, every cached diagram is compiled once more, the next time it is shown: both the
  engine's id and the SVG pipeline's revision are part of the cache key, and both changed. Diagrams
  that rendered before come out the same. The original TikZJax plugin's cache is still read where
  there is one.
- Letters with a dieresis (ä, ö, ü, also written as `\"u`), `Ł` and `ł`, and symbols such as
  `\spadesuit` no longer make the whole diagram fail. Nor do `°` `×` `±` `µ`, arrows, `™`, `§`,
  daggers, bulleted lists and siunitx's units such as `\degree`, `\micro` and `\ohm`; they are
  drawn from the math fonts, so `µ` comes out as the italic math `μ`. Nor do `£` `€` `©` `®` `ª`
  `º`, `\pounds`, `\copyright` and `\$` in a label, built from the Computer Modern text fonts; `€`
  is a C with a small `=` across it, LaTeX's own stand-in for a font without a euro.
- Exporting a note to PDF finishes within about a minute however many diagrams are uncached, with
  a short note in place of any that was not ready, and never a "Render diagram" button in the PDF.
  The same diagram shown twice, in two panes, a hover preview or an export while it compiles, no
  longer leaves one copy spinning forever.
- On iPhone and iPad, switching away while a diagram compiles no longer turns it into a "took
  longer than its time budget" error: it finishes when you come back. Diagrams no longer all
  recompile after the app returns, and the engine needs about half the memory while starting.
- Timeouts are fairer: starting the engine no longer counts against the first diagram, a slow
  diagram can no longer make the one next to it time out or fail, Retry on a timed-out diagram
  really runs it again, and any settings change gives timed-out diagrams another chance.
- Error cards say what happened — timed out earlier, an empty block, the undefined macro by name —
  and point at the right line when a preamble file has several lines, or at the preamble file and
  its line when that is where TeX stopped. After Retry or "Render diagram", the old card or button
  no longer stays under the diagram.
- Settings take effect at once, also when another device changes them through Sync. A new Preamble
  section sets the vault-wide preamble file, with file suggestions, and the folder preamble's name.
  Editing a preamble file updates Live Preview as well as Reading view.
- `scale=` and `width=` enlarge a diagram as well as shrink it, `scale=` applies the first time a
  diagram renders, and a reopened note keeps every diagram correctly framed.
- Colour modes: `colors=invert` or `preserve` on one diagram, or a change of the setting, no longer
  gives other copies of that diagram the wrong colours; invert no longer turns ink dark in a dark
  theme; and the zoom view shows a diagram in its own mode, without white shapes turning solid.
- Copy SVG, Save SVG, Finalize and the zoom view find the diagram at the cursor, even after a
  restart and in a list item in Live Preview, and Finalize puts each picture above its own diagram.
  Copy SVG, Save SVG and the zoom view also work in a blockquote or a callout. A diagram in a list
  item is compiled once for Live Preview and Reading view, not once for each. "Render all diagrams
  in this note" finishes, can be stopped, and says truthfully how many rendered; the diagnostics
  view shows each diagram's real outcome.
- Fast mode renders ahead of other diagrams; `%!tikz svgo=off` and the svgo setting really turn
  SVG optimisation off.
- Safer: diagrams can no longer carry stylesheets, external images or other active markup into a
  note, output that cannot be made safe is never shown or cached, and a diagram the sanitizer took
  something out of says what. Ordinary TikZ output is unchanged.
- The diagram cache keeps an exact count of its size instead of filling with phantom bytes and
  then emptying itself, and a cache hit does less storage work. "Reuse the previous plugin's
  cache" applies as soon as it is switched on.
- Pop-out windows no longer render every diagram at once as though they were a PDF export. Long
  sessions no longer hold on to closed tabs, hover previews and finished export windows, and
  disabling or updating the plugin no longer leaves the engine running.
- `main.js` and `styles.css` carry the licences of the libraries and fonts they embed, and say
  where the source is.
- The licence notices are corrected. The fonts are Basil K. Malyshev's BaKoMa Type 1 conversions of
  the Computer Modern, AMS, Euler and LaTeX designs, and `NOTICE` now says so, with the BaKoMa
  licence in `vendor/LICENSES/` and the CTAN location it requires. `NOTICE` also lists every TeX
  package the engine bundles, and the two npm packages `buffer` brings in, `base64-js` and
  `ieee754`; their licence texts are in `vendor/LICENSES/npm/`.
- The README starts from what someone new needs: what the plugin does, installing, writing a
  diagram, the `%!tikz` options (now including `preamble`, `twopass` and `wrap`), shared preambles
  and how they are cached, a list of questions that come up, and every bundled package and TikZ and
  pgfplots library, checked against the engine by a test.
- New: `CONTRIBUTING.md`, `SECURITY.md` (private vulnerability reporting), issue forms for bugs and
  package requests, and a pull request checklist.
- Releases run CI's whole gate on the tagged commit before publishing, and publish from a separate
  job that is the only one allowed to write. Their notes start with the section from this file.
- CI renders every test fixture through the engine and reports test coverage. Dependabot proposes
  dependency updates weekly, and the Engine workflow warns when an engine pin falls behind upstream
  or its Node line nears end of life.
- Development: typescript-eslint 8.71.2; `svgo`, which nothing used, is removed; `buffer` is pinned
  exactly; Node `^22.13.0 || ^24.0.0 || >=26.0.0`, which is what ESLint 10 and Vitest 5 accept.

## 0.1.4 — 2026-10-12

- Fewer false warnings. The bundled-library check reported `arrows.meta`,
  `decorations.pathreplacing`, `shapes.geometric` and others as missing under diagrams that rendered,
  because its file list stayed empty until the engine started, and a note served from the cache
  never starts it. The list now ships with the plugin.
- The character check uses a set measured from the engine itself (`npm run scan:native`, checked in
  CI), so it only warns about characters that really fail: Greek, Cyrillic and CJK outside math,
  `°` `×` `€` `™` `→` in text, and letters with a dieresis. The warning suggests the math form.
- A diagram with a dieresis, typed or written as `\"u`, still fails, but the error now says why and
  what to change, instead of an unexplained font metric error.
- Every cached diagram is compiled once more after updating, because the cache key now covers every
  engine source file. The output is the same.
- The engine image builds byte for byte the same on any machine (the cause was Perl's hash order in
  `language.dat`), on Node 22.23.3 from nodejs.org, checked by SHA-256. Dependencies updated, Vitest
  5 among them; GitHub Actions moved to current versions, pinned by commit; a typing fix for the
  store review, which lints with TypeScript 5.

## 0.1.3 — 2026-09-02

- Installs on mobile. `minAppVersion` was 1.13.0, for an API the plugin never called, and Obsidian
  for iOS was still on 1.12.7. It is now 1.7.2, derived from the APIs the plugin uses and checked by
  a lint rule that compares every call against it.
- Reproducible: building this tag on any machine produces the same `main.js` and `styles.css` as
  the published assets.

## 0.1.2 — 2026-09-02

- Builds from a clean checkout. The compressed TeX engine is committed, so `npm run build` needs
  neither Docker nor fifteen minutes; the community store's build verification failed on exactly
  that.
- The engine build is reproducible (the TeX clock is pinned, gzip is called with `-n`), so CI
  rebuilds it and diffs it against what is committed. The engine id no longer depends on the line
  endings of the checkout.
- From the store review: `buffer/` rather than `buffer`, and `createSvg` for the accessible-name
  `<title>`, which has to be in the SVG namespace to name anything.

## 0.1.1 — 2026-09-01

- Fixes the plugin failing to load on iOS. A regular expression used a lookbehind, which
  JavaScriptCore rejects before Safari 16.4, so the whole bundle failed to parse; two Safari 15.4
  methods would have thrown later. The production build now refuses to emit a bundle containing
  anything iOS cannot run.
- From the store's automated review: `setCssStyles` for real CSS properties, `createEl` for a
  `<style>` element, `setDestructive` for the cache-clearing button, `buffer` as a direct
  dependency, and build provenance attestations on the release assets.

## 0.1.0 — 2026-09-01

- First release: a rebuild of the Obsidian TikZJax plugin around a TeX engine built from source
  rather than vendored as an opaque blob.
- Cached diagrams paint in the same frame as the text, with no recompilation on a theme change.
- TeX errors are reported with the offending line instead of a broken-image icon, and one bad
  diagram no longer blocks every later one.
- PDF export waits for the diagrams and pins black on white.
- 245 TeX files, including pgfplots 1.18.1 with its libraries, circuitikz, chemfig, forest,
  mathtools, xparse and the expl3 layer.
