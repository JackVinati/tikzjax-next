/**
 * Finalize: commit a rendered diagram into the note as a real attachment, and undo it.
 *
 * See internal/DESIGN.md §7.9. This is the answer to upstream #95 and #33 ("get the SVG out"), and it
 * is the ONLY possible answer to #37/#47: Obsidian Publish runs zero community plugins, so a
 * committed `.svg` attachment is the only thing a visitor can ever see. It is also the mitigation
 * for the cache being deliberately device-local (§8) — an attachment syncs, an IndexedDB record
 * does not.
 *
 * This module is a PURE TEXT TRANSFORMATION over the note's markdown. No vault, no DOM, no
 * `obsidian` import, no clock. The caller owns the I/O: it renders the SVG, writes the attachment
 * with `fileManager.getAvailablePathForAttachment` + `vault.createBinary`, and applies the string
 * this module returns through `vault.process`. Keeping the rewrite pure is what lets the scanner —
 * which is where all the real difficulty lives — be exercised against a corpus in Node.
 *
 * The finalized form is
 *
 *     ![[diagram.svg]]
 *     %%
 *     ```tikz
 *     …the original block, byte for byte…
 *     ```
 *     %%
 *
 * The original fence is preserved VERBATIM inside an Obsidian `%%` comment. Three consequences,
 * all deliberate: the source is never lost, so finalize is not a one-way door; un-finalize is an
 * exact inverse rather than a re-serialization that could drift; and a reader of the raw markdown
 * (git, another editor, Publish's source view) still has the TeX.
 *
 * Reading view ends a `%%` comment at the next `%%` anywhere, and `%%` is an ordinary comment in TeX,
 * so a block with one in it goes inside an HTML comment instead, `<!--` and `-->` on lines of their
 * own, which ends at the first `-->` or `--!>`. A block with both is refused (`canFinalize`): no comment
 * Obsidian has can hold it. Everything that reads a note back knows both forms, and finalize writes
 * nothing it would not find again.
 *
 * A region directly under a line of text, with no blank line between, is left as it is. In
 * CommonMark an embed and a `%%` line do not interrupt a paragraph, but Obsidian's do: checked in
 * 1.15.1 (internal/DECISIONS.md D48), where neither form shows any of the TeX. They do not interrupt a
 * footnote's definition, so a block directly under one is refused. A blank line added to be safe could
 * not be taken back by un-finalize, which would not know who wrote it.
 *
 * OFFSETS ARE INVALIDATED BY ANY EDIT. `findTikzBlocks` returns spans against the text it was
 * given; a caller finalizing several blocks must either work back-to-front through the array or
 * re-scan after each rewrite. Both are tested.
 */

// -------------------------------------------------------------------------------------------
// Public contract

export interface TikzBlockSpan {
	/**
	 * Offsets into the note text, covering the whole fence including the backticks: `start` is the
	 * first character of the opening fence line (its indentation included), `end` is one past the
	 * last character of the closing fence line and does NOT include that line's terminator.
	 *
	 * When `finalized` is true the span widens to the whole finalized region — the `![[…]]` embed
	 * line, the comment and the fence inside it — because that is exactly what
	 * `unfinalizeBlock` must remove. A caller forced to re-derive the embed's extent itself could
	 * disagree with this module about where the region begins, and the disagreement would eat a
	 * line of someone's note.
	 */
	start: number;
	end: number;
	/**
	 * The block body, without the fence lines, dedented by the opening fence's indentation the way
	 * CommonMark dedents fenced content, and without its quote markers when it is in a blockquote
	 * (`findTikzBlockAt`). Informational: nothing in finalize/un-finalize round-trips through it —
	 * those use the verbatim slice — so an approximate dedent cannot corrupt a note.
	 *
	 * Every line keeps its terminator, the last one included, which is NOT what a code-block
	 * processor is given. Anything that wants to find the rendered diagram goes through
	 * `asProcessorSource` first.
	 */
	source: string;
	/** The info string after the opening backticks, e.g. 'tikz'. Trimmed, case preserved. */
	info: string;
	/** Already finalized: an embed immediately followed by a commented-out fence. */
	finalized: boolean;
}

// -------------------------------------------------------------------------------------------
// What this scanner deliberately does not model
//
// A note is CommonMark plus Obsidian's extensions, and a complete block parser is not what this
// module is for. Every divergence below is a decision, not an oversight:
//
//  * INDENTATION. CommonMark allows an opening fence 0-3 spaces of indentation and calls 4+ an
//    indented code block. We accept ANY leading spaces or tabs, because the fence we actually have
//    to find is the one inside a list item — where the container strips the marker's width before
//    CommonMark ever sees the fence, and we have no container stack to strip it with. The cost is
//    that a ```tikz line inside a 4-space indented code block is read as a fence. A tikz diagram
//    in a list is common; a fence quoted inside an indented code block is not.
//  * BLOCKQUOTES, callouts included. `findTikzBlocks` does not report `> ```tikz`. Rewriting it
//    means reproducing the whole lazy-continuation rule to know where the quote ends, and a wrong
//    answer would write an embed outside the quote it belongs to. Better to find nothing than to
//    find it in the wrong place. `findTikzBlockAt` does find it, for the commands that only read
//    the diagram: a wrong extent there costs a "not rendered yet", never a line of the note. It
//    takes the quote to end, and the block with it, at the first line without the opener's
//    markers, where Obsidian would read a lazy line as more of the block.
//  * A FENCE ON A LIST MARKER'S LINE, `1. ```tikz`, is not reported by `findTikzBlocks` either:
//    its embed would have to take the fence's place on that line, and un-finalize put the fence
//    back there. `findTikzBlockAt` finds it. Either way it is read as a fence, so nothing inside it
//    is mistaken for a block of its own, and it ends where Reading view ends its list item, so a
//    fence left open there does not swallow the diagrams after the item. That is the one container
//    the scanner reads: a fence on a line of its own inside a list item still runs to its closer.
//  * INLINE `%%comment%%` PAIRS, and a block comment opened by `%% text` rather than a bare `%%`.
//    Only a line whose entire content is `%%` toggles comment state here. That is the shape
//    Obsidian's own docs use for a block comment and the shape this module writes, and the
//    alternative — counting `%%` tokens anywhere — is actively wrong, because `%%` is an ordinary
//    double comment in TeX and appears inside real tikz sources.
//  * An HTML COMMENT is read when `<!--` starts its line, and ends at the first `-->`, fences or
//    not, as in Obsidian. One that starts in the middle of a line is not read as one, nor one four
//    columns in, which is indented code, unless it is in a list item.
//  * An UNCLOSED `%%` comments the rest of the note, which is what Obsidian renders. A block after
//    a stray `%%` line is therefore not reported: it does not render, so it has nothing to
//    finalize.

const FENCE_OPEN = /^([ \t]*)(`{3,}|~{3,})(.*)$/;
/** A blockquote marker, and the one space after it that belongs to the marker. */
const QUOTE_MARKER = /^[ \t]*>[ ]?/;
/** A list item's marker and the space after it, as it stands in front of a fence on its line. */
const LIST_MARKER = /^([ \t]*)([*+-]|\d{1,9}[.)])([ \t]+)/;
/** A task item's checkbox after the marker, whatever its status, and the space after it. */
const TASK_BOX = /^\[.\][ \t]/;
/** A line that starts a list item of its own, empty or not. */
const ITEM_START = /^[ \t]*(?:[*+-]|\d+[.)])(?:[ \t]|$)/;
/** Besides a fence and a new item, what ends a list item: a heading, a rule or a `%%` comment. */
const ITEM_BREAK = /^[ \t]*(?:#{1,6}(?:[ \t]|$)|([-*_])(?:[ \t]*\1){2,}[ \t]*$|%%[^%]*$)/;
/** Nothing, or spaces and tabs. */
const BLANK = /^[ \t]*$/;
/** A line that starts an HTML comment. */
const HTML_COMMENT = /^[ \t]*<!--/;

/** A comment finalize keeps a fence in. */
interface Wrapper {
	open: string;
	close: string;
	/** Whatever ends it in Reading view, so that none of it may be in the fence. */
	ends: readonly string[];
}

const PERCENT: Wrapper = { open: '%%', close: '%%', ends: ['%%'] };
/** Obsidian's sections run to `-->`, but Reading view is HTML, where `--!>` ends a comment as well. */
const HTML: Wrapper = { open: '<!--', close: '-->', ends: ['-->', '--!>'] };

/** The comment whose end is nowhere in the fence, `%%` when either will do; null when both are. */
function wrapperFor(fenceText: string): Wrapper | null {
	return [PERCENT, HTML].find((w) => !w.ends.some((end) => fenceText.includes(end))) ?? null;
}

/**
 * Whether the line is nothing but the marker, with spaces and tabs around it or none. See the note
 * above on why nothing looser is accepted of a `%%`.
 */
function isAlone(text: string, marker: string): boolean {
	const at = text.indexOf(marker);
	return at !== -1 && BLANK.test(text.slice(0, at)) && BLANK.test(text.slice(at + marker.length));
}
/** A wiki embed alone on its line. Markdown-style `![](x.svg)` is not written by us, so not read. */
const EMBED_LINE = /^[ \t]*!\[\[[^\]]+\]\][ \t]*$/;
/** An embed of an SVG, with a size or an alias or without. */
const SVG_EMBED = /\.svg[ \t]*(?:[|#][^\]]*)?\]\][ \t]*$/i;

// -------------------------------------------------------------------------------------------
// Lines
//
// Everything works on a line index with absolute offsets rather than on a regex over the whole
// text, which is what keeps CRLF from ever costing an offset: the terminator is carried beside the
// line instead of being part of it, and `start`/`end` are slices of the ORIGINAL string.

interface Line {
	/** Offset of the first character of the line. */
	start: number;
	/** Offset one past the last character, BEFORE the terminator. */
	end: number;
	/** The line without its terminator. */
	text: string;
	/** '\n', '\r\n', or '' on a final line with no terminator. */
	terminator: string;
}

function splitLines(text: string): Line[] {
	const lines: Line[] = [];
	let i = 0;
	for (;;) {
		const nl = text.indexOf('\n', i);
		if (nl === -1) {
			// A text that ends with a terminator has no trailing empty line; an empty text has
			// exactly one empty line, so that offsets into it are still expressible.
			if (i === text.length && lines.length > 0) break;
			lines.push({ start: i, end: text.length, text: text.slice(i), terminator: '' });
			break;
		}
		const end = nl > i && text.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
		lines.push({ start: i, end, text: text.slice(i, end), terminator: text.slice(end, nl + 1) });
		i = nl + 1;
	}
	return lines;
}

// -------------------------------------------------------------------------------------------
// Fences

interface Fence {
	indent: string;
	char: string;
	length: number;
	info: string;
}

function matchOpener(text: string): Fence | null {
	const m = FENCE_OPEN.exec(text);
	if (!m) return null;
	const indent = m[1] ?? '';
	const run = m[2] ?? '';
	const rest = m[3] ?? '';
	const char = run[0] ?? '`';
	// CommonMark: a backtick fence's info string may not contain a backtick, which is what keeps an
	// inline code span written with three or more backticks from opening a block.
	if (char === '`' && rest.includes('`')) return null;
	return { indent, char, length: run.length, info: rest.trim() };
}

/** An opening fence and what stands in front of it on its line. */
interface Opener extends Fence {
	/** Blockquote markers in front of it. Every line of the block carries as many. */
	quotes: number;
	/**
	 * Characters between the quote markers and the fence: its indentation, or a list item's marker
	 * and the space after it. Reading view takes up to this many off the start of each body line.
	 */
	width: number;
	/**
	 * For a fence on a list item's marker line, `1. ```tikz`, the column the item's content starts
	 * at, which a line has to reach to be sure of staying in the item. Null for a fence on a line of
	 * its own.
	 */
	item: number | null;
}

/**
 * `matchOpener` for a fence in a blockquote, or on a list item's marker line, as well.
 *
 * On a task item's line the checkbox stands between the marker and the fence. Reading view takes
 * it off the item's text before it looks for a fence (remark-parse 8 in the 1.14.4 bundle, with
 * `/^\[(.)][ \t]/`), and Live Preview off the line before it reads the fence's language. It is
 * not indentation: the lines below lose the item's own, so the checkbox does not count in `width`.
 */
function matchContainedOpener(text: string): Opener | null {
	let rest = text;
	let quotes = 0;
	for (let m = QUOTE_MARKER.exec(rest); m; m = QUOTE_MARKER.exec(rest)) {
		rest = rest.slice(m[0].length);
		quotes++;
	}
	const marker = LIST_MARKER.exec(rest);
	const length = marker?.[0].length ?? 0;
	const box = marker ? (TASK_BOX.exec(rest.slice(length))?.[0] ?? '') : '';
	const fence = matchOpener(rest.slice(length + box.length));
	if (!fence) return null;
	return {
		...fence,
		quotes,
		width: length + fence.indent.length,
		item: marker ? contentColumn(marker[1] ?? '', marker[2] ?? '', marker[3] ?? '') : null,
	};
}

/** The column after `whitespace` at the start of a line, a tab running to the next multiple of 4. */
function columnAfter(whitespace: string, from = 0): number {
	let column = from;
	for (const c of whitespace) column = c === '\t' ? column + 4 - (column % 4) : column + 1;
	return column;
}

/**
 * The column a list item's content starts at, counted as remark-parse 8 counts it: after the
 * marker, a tab runs to the next tab stop, and up to four spaces count, but only one when five or
 * more follow the marker, the rest then being part of the item's content.
 */
function contentColumn(indent: string, bullet: string, gap: string): number {
	const column = columnAfter(indent) + bullet.length;
	if (gap.startsWith('\t')) return columnAfter('\t', column);
	let spaces = 0;
	while (gap[spaces] === ' ') spaces++;
	return column + (spaces > 4 ? 1 : spaces);
}

/**
 * Whether a non-blank line under a fence on a list item's marker line is past the end of the item,
 * by the rule Reading view's parser follows (remark-parse 8 in the 1.14.4 bundle). A line indented
 * as far as the item's content is in the item. One that is not ends the item when it starts an
 * item of its own, follows a blank line, or opens a fence, a heading, a rule or a `%%` comment.
 * Other text carries the item on, plain text at the margin included, as does a line indented more
 * than four columns.
 */
function endsItem(text: string, item: number, afterBlank: boolean): boolean {
	const indent = columnAfter(leadingWhitespace(text));
	if (indent >= item) return false;
	if (ITEM_START.test(text)) return true;
	if (indent > 4) return false;
	return afterBlank || ITEM_BREAK.test(text) || matchOpener(text) !== null;
}

/** A line without its first `quotes` blockquote markers, or null when it has fewer. */
function unquote(text: string, quotes: number): string | null {
	let rest = text;
	for (let q = 0; q < quotes; q++) {
		const m = QUOTE_MARKER.exec(rest);
		if (!m) return null;
		rest = rest.slice(m[0].length);
	}
	return rest;
}

/**
 * A closing fence is at least as long as its opener and carries no info string.
 *
 * "At least as long" is the rule that makes a three-backtick line inside a `\node {…}` harmless
 * under a four-backtick opener, and it is why we compare against the opener's length, not 3.
 */
function isCloser(text: string, fence: Fence): boolean {
	let k = 0;
	while (k < text.length && (text[k] === ' ' || text[k] === '\t')) k++;
	let run = 0;
	while (k + run < text.length && text[k + run] === fence.char) run++;
	if (run < fence.length) return false;
	for (let p = k + run; p < text.length; p++) {
		const c = text[p];
		if (c !== ' ' && c !== '\t') return false;
	}
	return true;
}

interface FenceExtent {
	/**
	 * Index of the closing fence line, or null when the fence runs to the end of the note, of its
	 * blockquote or of its list item.
	 */
	closeLine: number | null;
	/**
	 * Last line the block occupies: the closing fence, the last line of the note, for a fence in a
	 * blockquote the last line of the quote, and for one on a list marker's line the last line of
	 * the item.
	 */
	lastLine: number;
}

/**
 * `quotes` is the opener's count of blockquote markers, which every line of the block carries.
 * `item` is the content column of the list item whose marker line the fence opens on, if it does.
 *
 * Such a fence ends with its item, as in Reading view. Without that, one left open in its item ran
 * on to the next closing fence in the note, and every diagram on the way was lost to Finalize and
 * the commands. The item's end is looked for before the closer: a closing fence less indented than
 * the item's content ends the item, and then opens a fence of its own.
 */
function scanFence(
	lines: Line[],
	openLine: number,
	fence: Fence,
	quotes = 0,
	item: number | null = null,
): FenceExtent {
	// The item's last line so far. Reading view leaves out of it the blank lines the item ends on,
	// unless they are indented as far as its content.
	let itemEnd = openLine;
	let afterBlank = false;
	for (let j = openLine + 1; j < lines.length; j++) {
		const line = lines[j];
		if (!line) continue;
		const text = unquote(line.text, quotes);
		if (text === null) return { closeLine: null, lastLine: j - 1 };
		if (item !== null) {
			const blank = text.trim() === '';
			if (!blank && endsItem(text, item, afterBlank)) return { closeLine: null, lastLine: itemEnd };
			if (!blank || columnAfter(text) >= item) itemEnd = j;
			afterBlank = blank;
		}
		if (isCloser(text, fence)) return { closeLine: j, lastLine: j };
	}
	// Unterminated. CommonMark ends the block at the end of the document; we do the same and stop,
	// which is what keeps this loop from running off the array or throwing.
	return { closeLine: null, lastLine: item === null ? lines.length - 1 : itemEnd };
}

/** Obsidian keys its code-block registry on the first token of the info string. */
function isTikzInfo(info: string): boolean {
	const first = info.split(/[ \t]+/, 1)[0] ?? '';
	return first.toLowerCase() === 'tikz';
}

/** CommonMark removes up to the opener's indentation from each content line, no more. */
function dedent(text: string, width: number): string {
	let k = 0;
	while (k < width && k < text.length) {
		const c = text[k];
		if (c !== ' ' && c !== '\t') break;
		k++;
	}
	return text.slice(k);
}

function bodyOf(
	lines: Line[],
	openLine: number,
	extent: FenceExtent,
	indentWidth: number,
	quotes = 0,
): string {
	const stop = extent.closeLine ?? extent.lastLine + 1;
	let out = '';
	for (let j = openLine + 1; j < stop; j++) {
		const line = lines[j];
		if (!line) continue;
		out += dedent(unquote(line.text, quotes) ?? '', indentWidth) + line.terminator;
	}
	return out;
}

/**
 * What Reading view hands a code-block processor for a block that Live Preview hands over as it
 * stands in the note: `opener` is the opening fence's line, `body` the lines between the fences,
 * joined by "\n" as the editor slices them. Null when `opener` does not open a tikz fence, or
 * opens one in a blockquote, which Live Preview never renders as a block.
 *
 * Live Preview hands over every body line with the list item's indentation in front of it, and
 * Reading view without: its parser takes off the item's indentation and then the fence's own, up
 * to as much as stands in front of the fence. On a line of its own that is the fence's
 * indentation, on a list item's marker line the marker and the space after it. Taking that many
 * spaces or tabs off each line is what the 1.14.4 parser does in every list we tried it on: bullet
 * and numbered, nested, indented with spaces or with tabs. It can part from it where the two are
 * mixed, tabs in front of the fence and spaces in front of its lines or the other way round.
 */
export function asReadingView(opener: string, body: string): string | null {
	const fence = matchContainedOpener(opener);
	if (!fence || fence.quotes > 0 || !isTikzInfo(fence.info)) return null;
	if (fence.width === 0) return body;
	return body
		.split('\n')
		.map((line) => dedent(line, fence.width))
		.join('\n');
}

/**
 * A scanned block's `source` in the form Obsidian hands a code-block processor — the form every
 * cache key was derived from.
 *
 * Obsidian drops the last body line's terminator: Reading view strips one trailing newline from
 * the code element's text, and Live Preview slices from the first body line to the END of the last
 * one (both read in the 1.14.4 bundle). The scanner keeps it, so a lookup keyed on the scanned text
 * missed every block, and Copy SVG, Save SVG, Finalize and the zoom view all said "That diagram
 * has not been rendered yet" about a diagram on screen. Line endings are made LF as well: a note
 * read from disk can carry CRLF, and the editor the processor reads from never does.
 *
 * Exactly one terminator, never a trim: a body that ends in a blank line reaches the processor
 * ending in a newline, and has to here too.
 */
export function asProcessorSource(source: string): string {
	const lf = source.split('\r\n').join('\n');
	return lf.endsWith('\n') ? lf.slice(0, -1) : lf;
}

// -------------------------------------------------------------------------------------------
// The scanner

/** The blocks finalize can rewrite in place: see the divergences above for the ones it cannot. */
export function findTikzBlocks(noteText: string): TikzBlockSpan[] {
	return scan(noteText)
		.filter((block) => block.inPlace)
		.map((block) => block.span);
}

/**
 * The block at `offset`, for the commands that read a diagram — Copy SVG, Save SVG, the zoom
 * view — rather than rewrite the note. Null when `offset` is in none.
 *
 * Besides every block `findTikzBlocks` reports, it finds the two kinds Obsidian renders and
 * finalize leaves alone: a fence in a blockquote or a callout, whose `source` has the quote
 * markers taken off as Reading view takes them off, and a fence on its list item's marker line.
 * A block covers its opening line from the first character, quote or list markers included, to
 * the end of its closing line, and `offset` may be at either end.
 */
export function findTikzBlockAt(noteText: string, offset: number): TikzBlockSpan | null {
	return scan(noteText).find(({ span }) => offset >= span.start && offset <= span.end)?.span ?? null;
}

interface ScannedBlock {
	span: TikzBlockSpan;
	/** Whether finalize can rewrite it: not in a blockquote, not on a list item's marker line. */
	inPlace: boolean;
}

function scan(noteText: string): ScannedBlock[] {
	const lines = splitLines(noteText);
	const blocks: ScannedBlock[] = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i];
		if (!line) break;

		const fence = matchContainedOpener(line.text);
		if (fence) {
			const extent = scanFence(lines, i, fence, fence.quotes, fence.item);
			// Every fence is consumed, but only tikz fences are reported: this is what makes a
			// tikz block nested inside a larger ````markdown block invisible, since the inner
			// opener is never looked at as a line in its own right.
			if (isTikzInfo(fence.info)) {
				const last = lines[extent.lastLine];
				blocks.push({
					span: {
						start: line.start,
						end: last ? last.end : noteText.length,
						source: bodyOf(lines, i, extent, fence.width, fence.quotes),
						info: fence.info,
						finalized: false,
					},
					inPlace: fence.quotes === 0 && fence.item === null,
				});
			}
			i = extent.lastLine + 1;
			continue;
		}

		if (isAlone(line.text, PERCENT.open)) {
			const region = matchFinalizedRegion(lines, i);
			if (region) {
				blocks.push({ span: region.span, inPlace: true });
				i = region.nextLine;
				continue;
			}
			i = skipComment(lines, i);
			continue;
		}

		if (HTML_COMMENT.test(line.text)) {
			const region = matchFinalizedRegion(lines, i);
			if (region) {
				blocks.push({ span: region.span, inPlace: true });
				i = region.nextLine;
				continue;
			}
			if (columnAfter(leadingWhitespace(line.text)) < 4 || isInListItem(lines, i)) {
				i = skipHtmlComment(lines, i);
				continue;
			}
		}

		i++;
	}

	return blocks;
}

/**
 * The file a finalized region embeds, `region` being exactly that region's lines: what stands between
 * `![[` and `]]` less a size, an alias or a heading. Null when the lines are anything else.
 */
export function embedOver(region: string): string | null {
	const [span, ...more] = findTikzBlocks(region);
	if (!span?.finalized || more.length > 0 || span.start !== 0 || span.end !== region.length) return null;
	return /!\[\[([^\]|#]+)/.exec(region)?.[1]?.trim() ?? null;
}

interface FinalizedMatch {
	span: TikzBlockSpan;
	nextLine: number;
}

/**
 * `openLine` is the `%%` or `<!--` that opens the wrapper; the embed sits on the line above it.
 *
 * This runs BEFORE the generic comment skip, and that order is the whole trick: a finalized block
 * is by construction a fence inside a comment, i.e. exactly the thing the comment rule is there to
 * hide. Without the special case, finalize would be a one-way door — the block would vanish from
 * the scan and un-finalize would have nothing to act on.
 */
function matchFinalizedRegion(lines: Line[], openLine: number): FinalizedMatch | null {
	const embed = lines[openLine - 1];
	if (!embed || !EMBED_LINE.test(embed.text)) return null;

	const wrapper = [PERCENT, HTML].find((w) => isAlone(lines[openLine]?.text ?? '', w.open));
	if (!wrapper) return null;
	// Finalize embeds an SVG. Someone's own photo over their own commented-out diagram is neither's to
	// take away, as un-finalize would. A `%%` region has been read with any embed since 0.1.0, and one
	// whose attachment was converted to a PNG is still un-finalized.
	if (wrapper === HTML && !SVG_EMBED.test(embed.text)) return null;

	const fenceLine = lines[openLine + 1];
	if (!fenceLine) return null;
	const fence = matchOpener(fenceLine.text);
	if (!fence || !isTikzInfo(fence.info)) return null;

	const extent = scanFence(lines, openLine + 1, fence);
	if (extent.closeLine === null) return null;

	const closer = lines[extent.closeLine + 1];
	if (!closer || !isAlone(closer.text, wrapper.close)) return null;

	return {
		span: {
			start: embed.start,
			end: closer.end,
			source: bodyOf(lines, openLine + 1, extent, fence.indent.length),
			info: fence.info,
			finalized: true,
		},
		nextLine: extent.closeLine + 2,
	};
}

/**
 * Skip an Obsidian block comment, stepping OVER any fence inside it.
 *
 * Stepping over fences matters because a commented-out tikz block routinely contains `%%` lines of
 * its own — `%` is TeX's comment character and `%%` is an ordinary section rule in TeX source. A
 * scanner that ended the comment at the first `%%` it saw would resume in the middle of a block
 * body and start reporting its `\draw` lines as note content.
 */
function skipComment(lines: Line[], openLine: number): number {
	let j = openLine + 1;
	while (j < lines.length) {
		const line = lines[j];
		if (!line) break;
		const fence = matchOpener(line.text);
		if (fence) {
			j = scanFence(lines, j, fence).lastLine + 1;
			continue;
		}
		if (isAlone(line.text, PERCENT.open)) return j + 1;
		j++;
	}
	return lines.length;
}

/**
 * Skip an HTML comment, to the line after the one its first `-->` is on. Not stepping over fences,
 * unlike above: a fence hides nothing from it, which is why a block with `-->` in its TeX is never
 * put in one.
 */
function skipHtmlComment(lines: Line[], openLine: number): number {
	for (let j = openLine; j < lines.length; j++) {
		const text = lines[j]?.text ?? '';
		// `<!-->` and `<!--->` are whole comments in Reading view, as in HTML.
		const from = j === openLine ? text.indexOf('<!--') + 2 : 0;
		if (text.includes('-->', from)) return j + 1;
	}
	return lines.length;
}

/** Whether an indented line belongs to a list item above it, by the lines less indented than it. */
function isInListItem(lines: Line[], index: number): boolean {
	let limit = columnAfter(leadingWhitespace(lines[index]?.text ?? ''));
	for (let j = index - 1; j >= 0 && limit > 0; j--) {
		const text = lines[j]?.text ?? '';
		const column = columnAfter(leadingWhitespace(text));
		if (text.trim() === '' || column >= limit) continue;
		if (ITEM_START.test(text)) return true;
		limit = column;
	}
	return false;
}

// -------------------------------------------------------------------------------------------
// Rewrites

/**
 * Whether `finalizeBlock` will take the block. It does not when the TeX has both `%%` and `-->` or `--!>` in it,
 * when the fence is never closed, or when what stands above would take the region in: a footnote's
 * definition, or an unclosed fence on a list item's marker line, which runs on into an HTML comment
 * under it, though not into a `%%`.
 */
export function canFinalize(noteText: string, span: TikzBlockSpan): boolean {
	try {
		finalizeBlock(noteText, span, 'diagram.svg');
		return true;
	} catch {
		return false;
	}
}

/**
 * Replace a block with its finalized form: an `![[attachmentName]]` embed followed by the original
 * fence, verbatim, inside a comment (`wrapperFor`).
 *
 * `attachmentName` is the file name as it should appear in the embed, extension included — i.e.
 * what `fileManager.getAvailablePathForAttachment` handed the caller, made vault-relative or
 * shortened to taste. This module does not append `.svg`: an embed naming a file that does not
 * exist is a broken image in every reader, and guessing an extension for the caller is how that
 * happens.
 *
 * Re-finalizing an already-finalized span is supported and rewrites the embed and the comment's
 * markers, so pointing a block at a freshly rendered attachment never touches the preserved source.
 *
 * Throws rather than guessing when the span no longer describes the text (the note changed under
 * the caller), when the fence is unterminated — see `fenceTextOf` — when no comment can hold the TeX,
 * or when the region written would not be found again, so that it could not be undone.
 */
export function finalizeBlock(noteText: string, span: TikzBlockSpan, attachmentName: string): string {
	assertEmbeddableName(attachmentName);
	const fenceText = fenceTextOf(noteText, span);
	const wrapper = wrapperFor(fenceText);
	if (!wrapper) {
		throw new Error('tikz finalize: the TeX has both %% and --> in it, so no comment can hold it');
	}
	// The embed would be taken into the footnote, and the comment's end left to open one over the note.
	const above =
		noteText
			.slice(0, Math.max(0, span.start - 1))
			.split('\n')
			.pop() ?? '';
	if (/^[ \t]*\[\^[^\]]+\]:/.test(above)) {
		throw new Error('tikz finalize: the block is directly under a footnote, which would take it in');
	}
	const eol = eolWithin(noteText, span);
	const indent = leadingWhitespace(fenceText);

	// The comment's markers take the fence's own indentation, so finalizing a diagram that lives in
	// a list item leaves the whole region inside that list item.
	const region = [
		`${indent}![[${attachmentName}]]`,
		`${indent}${wrapper.open}`,
		fenceText,
		`${indent}${wrapper.close}`,
	].join(eol);

	// Nothing is inserted before the region, not even a blank line: see this file's header.
	const out = noteText.slice(0, span.start) + region + noteText.slice(span.end);
	const end = span.start + region.length;
	// Up to the region's end, since the scanner never looks back.
	if (
		!findTikzBlocks(out.slice(0, end)).some((b) => b.finalized && b.start === span.start && b.end === end)
	) {
		throw new Error('tikz finalize: the block could not be found again where it is, so not undone');
	}
	return out;
}

/**
 * The exact inverse: restore the fence and remove the embed and the comment around it.
 *
 * A span that is not finalized returns the note unchanged rather than throwing, so a caller can
 * map un-finalize over every block in a note without filtering first. A span that CLAIMS to be
 * finalized but no longer parses does throw — that is a stale offset, and the only safe thing to
 * do with a stale offset is refuse.
 */
export function unfinalizeBlock(noteText: string, span: TikzBlockSpan): string {
	if (!span.finalized) return noteText;
	const fenceText = fenceTextOf(noteText, span);
	return noteText.slice(0, span.start) + fenceText + noteText.slice(span.end);
}

// -------------------------------------------------------------------------------------------
// Rewrite helpers

/**
 * The original fence, verbatim, for either kind of span.
 *
 * Everything both rewrites need comes from here, re-derived from `noteText` rather than trusted
 * from the span, so a span that has drifted out of date fails loudly instead of splicing a comment
 * marker into the middle of somebody's prose.
 */
function fenceTextOf(noteText: string, span: TikzBlockSpan): string {
	if (span.start < 0 || span.end > noteText.length || span.start >= span.end) {
		throw new Error('tikz finalize: span is out of range for this note text');
	}
	const region = noteText.slice(span.start, span.end);
	const lines = splitLines(region);

	if (!span.finalized) {
		const first = lines[0];
		const fence = first ? matchOpener(first.text) : null;
		if (!fence) throw new Error('tikz finalize: span does not start at a code fence');
		if (scanFence(lines, 0, fence).closeLine === null) {
			// An unterminated fence cannot round-trip: its own missing closer swallows the
			// comment's end, so the region would no longer scan as finalized and
			// un-finalize could never give the note back. Refusing is the honest failure.
			throw new Error('tikz finalize: refusing to finalize an unterminated code fence');
		}
		return region;
	}

	const embed = lines[0];
	const opener = lines[1];
	const fenceLine = lines[2];
	const fence = fenceLine ? matchOpener(fenceLine.text) : null;
	if (
		!embed ||
		!opener ||
		!fenceLine ||
		!fence ||
		!EMBED_LINE.test(embed.text) ||
		![PERCENT, HTML].some((w) => isAlone(opener.text, w.open))
	) {
		throw new Error('tikz finalize: span is marked finalized but does not contain a finalized block');
	}
	const close = scanFence(lines, 2, fence).closeLine;
	const last = close === null ? undefined : lines[close];
	if (!last)
		throw new Error('tikz finalize: span is marked finalized but does not contain a finalized block');
	return region.slice(fenceLine.start, last.end);
}

function leadingWhitespace(text: string): string {
	let k = 0;
	while (k < text.length && (text[k] === ' ' || text[k] === '\t')) k++;
	return text.slice(0, k);
}

/**
 * The line ending to write, taken from inside the block itself.
 *
 * Not from the note's first line and not from a global majority vote: a note can mix endings (a
 * synced vault, a git checkout with `autocrlf`, a paste from a Windows editor), and the only
 * ending guaranteed not to look wrong beside the text we are splicing is the one that text
 * already uses.
 */
function eolWithin(noteText: string, span: TikzBlockSpan): string {
	let nl = noteText.indexOf('\n', span.start);
	if (nl === -1 || nl >= span.end) nl = noteText.indexOf('\n');
	if (nl === -1) return '\n';
	return nl > 0 && noteText.charCodeAt(nl - 1) === 13 ? '\r\n' : '\n';
}

function assertEmbeddableName(name: string): void {
	if (name.trim() === '') throw new Error('tikz finalize: attachment name is empty');
	// A line break would split the embed in two, and ANY square bracket breaks it — not just a
	// doubled one. `![[a]b.svg]]` closes at the first `]]` it can find and matches neither
	// Obsidian's wiki-link grammar (which excludes `[` and `]` from a link target) nor this
	// module's own `EMBED_LINE`. The consequence is the one thing finalize must never do: the
	// region stops scanning as finalized, so the preserved TeX is sealed inside a comment that
	// un-finalize can no longer reopen, and the embed does not render either — which is the entire
	// point of writing it. Found in review by round-tripping every name shape a vault can produce.
	if (/[\r\n]/.test(name) || /[[\]]/.test(name)) {
		throw new Error('tikz finalize: attachment name cannot contain a line break or square brackets');
	}
}
