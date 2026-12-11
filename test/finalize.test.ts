import { describe, expect, it } from 'vitest';
import {
	asProcessorSource,
	asReadingView,
	canFinalize,
	findTikzBlockAt,
	findTikzBlocks,
	finalizeBlock,
	unfinalizeBlock,
	type TikzBlockSpan,
} from '../src/note/finalize';
import { BLOCKS, livePreviewWidget } from './support/obsidian-blocks';

// Notes are written as line arrays and joined with an explicit terminator, so every test says out
// loud which line ending it is about. A trailing '' element is a trailing newline — the thing a
// round-trip assertion is most likely to lose and least likely to be noticed losing.
function note(lines: string[], eol = '\n'): string {
	return lines.join(eol);
}

/** The one thing a caller can never be allowed to get wrong: what the offsets actually select. */
function sliceOf(text: string, span: TikzBlockSpan): string {
	return text.slice(span.start, span.end);
}

function only(spans: TikzBlockSpan[]): TikzBlockSpan {
	expect(spans).toHaveLength(1);
	return spans[0] as TikzBlockSpan;
}

// -------------------------------------------------------------------------------------------

describe('findTikzBlocks: the fence itself', () => {
	it('selects the whole fence, backticks included, and nothing around it', () => {
		const text = note(['# Heading', '', '```tikz', '\\draw (0,0) -- (1,1);', '```', '', 'after', '']);
		const span = only(findTikzBlocks(text));

		expect(sliceOf(text, span)).toBe(note(['```tikz', '\\draw (0,0) -- (1,1);', '```']));
		expect(span.source).toBe('\\draw (0,0) -- (1,1);\n');
		expect(span.info).toBe('tikz');
		expect(span.finalized).toBe(false);
	});

	it('does not close a four-backtick fence on a three-backtick line inside a \\node', () => {
		// The reason the closing fence has to match the opening LENGTH rather than just be a fence:
		// a tikz label can legitimately contain a run of backticks, and a scanner that stopped at
		// the first ``` would cut the block in half and finalize a fragment.
		const text = note(['````tikz', '\\node {```};', '\\draw (0,0);', '````', '']);
		const span = only(findTikzBlocks(text));

		expect(span.source).toBe(note(['\\node {```};', '\\draw (0,0);', '']));
		expect(sliceOf(text, span).endsWith('````')).toBe(true);
	});

	it('accepts a closing fence longer than its opener', () => {
		const text = note(['```tikz', '\\draw (0,0);', '``````', '']);
		expect(only(findTikzBlocks(text)).source).toBe('\\draw (0,0);\n');
	});

	it('reads tilde fences', () => {
		const text = note(['~~~tikz', '\\draw (0,0);', '~~~', '']);
		const span = only(findTikzBlocks(text));

		expect(span.source).toBe('\\draw (0,0);\n');
		expect(sliceOf(text, span)).toBe(note(['~~~tikz', '\\draw (0,0);', '~~~']));
	});

	it('does not close a tilde fence with backticks, or the reverse', () => {
		const text = note(['~~~tikz', '```', '\\draw (0,0);', '~~~', '']);
		expect(only(findTikzBlocks(text)).source).toBe(note(['```', '\\draw (0,0);', '']));
	});

	it('ignores fences in other languages, and matches the language case-insensitively', () => {
		const text = note(['```js', 'const tikz = 1;', '```', '', '```TikZ', '\\draw (0,0);', '```', '']);
		const span = only(findTikzBlocks(text));

		expect(span.info).toBe('TikZ');
		expect(span.source).toBe('\\draw (0,0);\n');
	});

	it('does not treat ```tikzcd as a tikz block', () => {
		// The registry is keyed on the whole first token; `tikzcd` is a different processor (and may
		// belong to another plugin entirely). Finalizing someone else's block would be vandalism.
		const text = note(['```tikzcd', 'A \\to B', '```', '']);
		expect(findTikzBlocks(text)).toEqual([]);
	});

	it('does not see a tikz fence nested inside a larger markdown block', () => {
		// A tutorial note quoting the plugin's own syntax inside a ````markdown block must not have
		// its example silently replaced by an attachment.
		const text = note(['````markdown', '```tikz', '\\draw (0,0);', '```', '````', '']);
		expect(findTikzBlocks(text)).toEqual([]);
	});
});

describe('findTikzBlocks: indentation', () => {
	it('keeps a list item indentation in the offsets and strips it from the source', () => {
		const text = note(['- item', '  ```tikz', '  \\draw (0,0);', '  ```', '', 'tail', '']);
		const span = only(findTikzBlocks(text));

		expect(sliceOf(text, span)).toBe(note(['  ```tikz', '  \\draw (0,0);', '  ```']));
		// Dedented by the opener's indentation, the way CommonMark dedents fenced content — the
		// source that reaches TeX must not carry the list's two spaces.
		expect(span.source).toBe('\\draw (0,0);\n');
	});

	it('accepts a closing fence indented differently from its opener', () => {
		const text = note(['- item', '  ```tikz', '  \\draw (0,0);', '    ```', '']);
		const span = only(findTikzBlocks(text));

		expect(sliceOf(text, span).endsWith('    ```')).toBe(true);
		expect(span.source).toBe('\\draw (0,0);\n');
	});

	it('never dedents past the opener indentation', () => {
		const text = note(['  ```tikz', '      \\draw (0,0);', '  ```', '']);
		expect(only(findTikzBlocks(text)).source).toBe('    \\draw (0,0);\n');
	});
});

describe('findTikzBlocks: an unterminated fence', () => {
	it('ends the block at the end of the note instead of throwing', () => {
		const text = note(['prose', '```tikz', '\\draw (0,0);', '']);
		const span = only(findTikzBlocks(text));

		expect(span.end).toBeLessThanOrEqual(text.length);
		expect(sliceOf(text, span)).toBe(note(['```tikz', '\\draw (0,0);']));
		expect(span.source).toBe('\\draw (0,0);\n');
	});

	it('terminates on a lone opening fence as the last line of the note', () => {
		const text = note(['prose', '```tikz']);
		const span = only(findTikzBlocks(text));

		expect(span.source).toBe('');
		expect(sliceOf(text, span)).toBe('```tikz');
	});

	it('does not throw or hang on an empty note, whitespace, or a bare fence character run', () => {
		expect(findTikzBlocks('')).toEqual([]);
		expect(findTikzBlocks('\n\n\n')).toEqual([]);
		expect(findTikzBlocks('```')).toEqual([]);
		expect(findTikzBlocks('~~~~~~')).toEqual([]);
	});
});

describe('findTikzBlocks: %% comments', () => {
	it('does not report a tikz fence that is inside a plain %% comment', () => {
		// A commented-out block does not render, so there is nothing to finalize. Reporting it would
		// mean writing an attachment for a diagram the reader never sees.
		const text = note(['%%', '```tikz', '\\draw (0,0);', '```', '%%', '', 'tail', '']);
		expect(findTikzBlocks(text)).toEqual([]);
	});

	it('resumes scanning after the comment closes', () => {
		const text = note(['%%', 'a note to self', '%%', '', '```tikz', '\\draw (0,0);', '```', '']);
		expect(only(findTikzBlocks(text)).source).toBe('\\draw (0,0);\n');
	});

	it('is not confused by %% lines inside a tikz body', () => {
		// `%` is TeX's comment character, so `%%` is ordinary source. A scanner that treated it as a
		// comment delimiter would end the block in the middle of the diagram.
		const text = note(['```tikz', '%% a TeX section rule', '\\draw (0,0);', '%%', '```', '']);
		const span = only(findTikzBlocks(text));

		expect(span.source).toBe(note(['%% a TeX section rule', '\\draw (0,0);', '%%', '']));
	});

	it('is not confused by %% lines inside a fence that is itself inside a comment', () => {
		const text = note(['%%', '```tex', '%%', '```', '%%', '', '```tikz', '\\draw (0,0);', '```', '']);
		expect(only(findTikzBlocks(text)).source).toBe('\\draw (0,0);\n');
	});

	it('treats an unclosed %% as commenting the rest of the note', () => {
		// Documented divergence, and it matches what Obsidian renders: a block after a stray `%%`
		// does not render, so it has nothing to finalize.
		const text = note(['%%', 'forgot to close this', '', '```tikz', '\\draw (0,0);', '```', '']);
		expect(findTikzBlocks(text)).toEqual([]);
	});
});

describe('findTikzBlocks: recognising a finalized block', () => {
	const finalized = note([
		'intro',
		'',
		'![[Diagram 1.svg]]',
		'%%',
		'```tikz',
		'\\draw (0,0);',
		'```',
		'%%',
		'',
		'tail',
		'',
	]);

	it('covers the embed, the wrapper and the fence, and reports the preserved source', () => {
		const span = only(findTikzBlocks(finalized));

		expect(span.finalized).toBe(true);
		expect(sliceOf(finalized, span)).toBe(
			note(['![[Diagram 1.svg]]', '%%', '```tikz', '\\draw (0,0);', '```', '%%']),
		);
		expect(span.source).toBe('\\draw (0,0);\n');
		expect(span.info).toBe('tikz');
	});

	it('keeps scanning after a finalized block', () => {
		const text = finalized + note(['```tikz', '\\draw (1,1);', '```', '']);
		const spans = findTikzBlocks(text);

		expect(spans.map((s) => s.finalized)).toEqual([true, false]);
		expect(spans[1]?.source).toBe('\\draw (1,1);\n');
	});

	it('does not call a commented-out fence finalized when no embed precedes it', () => {
		const text = note(['%%', '```tikz', '\\draw (0,0);', '```', '%%', '']);
		expect(findTikzBlocks(text)).toEqual([]);
	});

	it('does not call it finalized when the embed is separated by a blank line', () => {
		// Adjacency is the whole signal. If a blank line counted, un-finalize would delete an embed
		// that belongs to the paragraph above it.
		const text = note(['![[a.svg]]', '', '%%', '```tikz', '\\draw (0,0);', '```', '%%', '']);
		expect(findTikzBlocks(text)).toEqual([]);
	});

	it('does not call it finalized when the commented fence is another language', () => {
		const text = note(['![[a.svg]]', '%%', '```js', 'x', '```', '%%', '']);
		expect(findTikzBlocks(text)).toEqual([]);
	});
});

describe('findTikzBlockAt', () => {
	for (const block of BLOCKS) {
		it(`finds the block in ${block.name}, as Reading view hands it to the processor`, () => {
			const span = findTikzBlockAt(block.note, block.note.indexOf(block.marker));
			expect(span).not.toBeNull();
			expect(asProcessorSource(span?.source ?? '')).toBe(block.reading);
		});
	}

	it('covers the fence lines and their quote markers, and nothing around them', () => {
		const text = note(['> [!note]', '> ```tikz', '> \\draw (0,0);', '> ```', '', 'after', '']);
		const span = findTikzBlockAt(text, text.indexOf('draw'));

		expect(span && sliceOf(text, span)).toBe(note(['> ```tikz', '> \\draw (0,0);', '> ```']));
		expect(findTikzBlockAt(text, text.indexOf('> ```tikz'))).toEqual(span);
		expect(findTikzBlockAt(text, text.indexOf('[!note]'))).toBeNull();
		expect(findTikzBlockAt(text, text.indexOf('after'))).toBeNull();
	});

	it('ends a quoted block where the quote ends', () => {
		const text = note(['> ```tikz', '> \\draw (0,0);', '', 'after', '']);

		expect(findTikzBlockAt(text, text.indexOf('draw'))?.source).toBe('\\draw (0,0);\n');
		expect(findTikzBlockAt(text, text.indexOf('after'))).toBeNull();
	});

	it('takes off as many quote markers as the opening fence has', () => {
		const text = note(['> > ```tikz', '> > \\draw (0,0);', '> >   \\draw (1,1);', '> > ```', '']);
		expect(findTikzBlockAt(text, text.indexOf('draw'))?.source).toBe('\\draw (0,0);\n  \\draw (1,1);\n');
	});

	it('does not find a block inside a %% comment, which does not render', () => {
		const text = note(['%%', '> ```tikz', '> \\draw (0,0);', '> ```', '%%', '']);
		expect(findTikzBlockAt(text, text.indexOf('draw'))).toBeNull();
	});

	it('finds a finalized block, from its embed as well', () => {
		const text = note(['![[d.svg]]', '%%', '```tikz', '\\draw (0,0);', '```', '%%', '']);
		const span = findTikzBlockAt(text, 2);

		expect(span?.finalized).toBe(true);
		expect(span?.source).toBe('\\draw (0,0);\n');
	});
});

describe('asReadingView', () => {
	for (const block of BLOCKS.filter((b) => b.livePreview === 'lines')) {
		it(`gives what Reading view hands the processor for ${block.name}`, () => {
			const { source, section } = livePreviewWidget(block.note);
			const opener = section.text.split('\n')[section.lineStart] ?? '';
			expect(asReadingView(opener, source)).toBe(block.reading);
		});
	}

	it('takes off no more than what stands in front of the opening fence, and keeps blank lines', () => {
		expect(asReadingView('  ```tikz', '      \\draw (0,0);\n\n\\draw (1,1);')).toBe(
			'    \\draw (0,0);\n\n\\draw (1,1);',
		);
	});

	it("keeps the indentation of a top-level body, which is the block's own", () => {
		expect(asReadingView('```tikz', '  \\draw (0,0);')).toBe('  \\draw (0,0);');
	});

	it("reads past a task item's checkbox, whatever its status, and takes off the item's indentation", () => {
		expect(asReadingView('- [/] ```tikz', '  \\draw (0,0);')).toBe('\\draw (0,0);');
		expect(asReadingView('1. [x] ```tikz', '   \\draw (0,0);')).toBe('\\draw (0,0);');
		expect(asReadingView('- [ ]  ```tikz', '   \\draw (0,0);')).toBe('\\draw (0,0);');
	});

	it('is null for a line that does not open a tikz fence, and for a fence in a quote', () => {
		expect(asReadingView('- item', '  \\draw (0,0);')).toBeNull();
		expect(asReadingView('  ```js', '  x = 1')).toBeNull();
		expect(asReadingView('> ```tikz', '> \\draw (0,0);')).toBeNull();
	});
});

// -------------------------------------------------------------------------------------------

describe('finalizeBlock', () => {
	it('writes the embed and preserves the fence verbatim inside a comment', () => {
		const text = note(['# Note', '', '```tikz', '\\draw (0,0) -- (1,1);', '```', '', 'tail', '']);
		const out = finalizeBlock(text, only(findTikzBlocks(text)), 'Note diagram.svg');

		expect(out).toBe(
			note([
				'# Note',
				'',
				'![[Note diagram.svg]]',
				'%%',
				'```tikz',
				'\\draw (0,0) -- (1,1);',
				'```',
				'%%',
				'',
				'tail',
				'',
			]),
		);
	});

	it('keeps the region inside the list item the diagram lived in', () => {
		const text = note(['- item', '  ```tikz', '  \\draw (0,0);', '  ```', '']);
		const out = finalizeBlock(text, only(findTikzBlocks(text)), 'd.svg');

		expect(out).toBe(
			note(['- item', '  ![[d.svg]]', '  %%', '  ```tikz', '  \\draw (0,0);', '  ```', '  %%', '']),
		);
	});

	it('re-finalizing swaps the embed and leaves the preserved source untouched', () => {
		const text = note(['![[old.svg]]', '%%', '```tikz', '\\draw (0,0);', '```', '%%', '']);
		const out = finalizeBlock(text, only(findTikzBlocks(text)), 'new.svg');

		expect(out).toBe(note(['![[new.svg]]', '%%', '```tikz', '\\draw (0,0);', '```', '%%', '']));
	});

	it('refuses an unterminated fence rather than writing something it cannot undo', () => {
		const text = note(['```tikz', '\\draw (0,0);', '']);
		const span = only(findTikzBlocks(text));

		expect(() => finalizeBlock(text, span, 'd.svg')).toThrow(/unterminated/);
	});

	it('refuses an attachment name that would break the embed', () => {
		const text = note(['```tikz', '\\draw (0,0);', '```', '']);
		const span = only(findTikzBlocks(text));

		expect(() => finalizeBlock(text, span, '')).toThrow();
		expect(() => finalizeBlock(text, span, '   ')).toThrow();
		expect(() => finalizeBlock(text, span, 'a]]b.svg')).toThrow();
		expect(() => finalizeBlock(text, span, 'a\nb.svg')).toThrow();
		// A subfolder and an alias are both legitimate and must still work.
		expect(finalizeBlock(text, span, 'attachments/d.svg|300')).toContain('![[attachments/d.svg|300]]');
	});

	it('never writes a region its own scanner cannot find again', () => {
		// The requirement finalize exists to keep: it is not a one-way door. Whatever name the
		// caller hands us, the result must either be refused outright or come back from
		// `findTikzBlocks` as a finalized span — otherwise the preserved TeX is sealed inside a
		// comment that nothing can reopen, and the user's source is gone from the plugin's view.
		//
		// A single `]` was the hole: it closes the embed early, so `![[a]b.svg]]` is neither a
		// wiki-link Obsidian resolves nor a line this module recognises.
		const text = note(['```tikz', '\\draw (0,0);', '```', '']);
		const names = [
			'd.svg',
			'My Note 1.svg',
			'attachments/My Note.svg',
			'attachments/d.svg|300',
			'ä — diagram.svg',
			'a-b_c (1).svg',
			'a]b.svg',
			'a[b.svg',
			'a]]b.svg',
		];

		for (const name of names) {
			let out: string;
			try {
				out = finalizeBlock(text, only(findTikzBlocks(text)), name);
			} catch {
				continue; // A refusal is a safe outcome; a silently unrecoverable note is not.
			}
			const spans = findTikzBlocks(out);
			expect(spans, `name ${JSON.stringify(name)} produced ${JSON.stringify(out)}`).toHaveLength(1);
			expect(spans[0]?.finalized, `name ${JSON.stringify(name)}`).toBe(true);
			expect(unfinalizeBlock(out, spans[0] as TikzBlockSpan)).toBe(text);
		}
	});

	it('refuses a span that no longer describes the note', () => {
		const text = note(['```tikz', '\\draw (0,0);', '```', '']);
		const stale = { ...only(findTikzBlocks(text)), start: 2 };

		expect(() => finalizeBlock(text, stale, 'd.svg')).toThrow();
		expect(() => finalizeBlock('short', { ...stale, start: 0, end: 900 }, 'd.svg')).toThrow(
			/out of range/,
		);
	});
});

/**
 * Reading view ends a `%%` comment at the next `%%` anywhere, so one around TeX with a `%% axes` line
 * showed the rest of the source as text and ran into the note after it. Checked in Obsidian 1.15.1,
 * as is that nothing shows of any of these regions: internal/DECISIONS.md D48.
 */
describe('a block whose TeX has %% in it', () => {
	const fence = ['```tikz', '%% axes', '\\draw (0,0) -- (1,1);', '', '\\node {x}; %%% end', '```'];
	const text = note(['Before', '', ...fence, '', 'After', '']);

	it('is kept in an HTML comment, which %% does not end', () => {
		expect(finalizeBlock(text, only(findTikzBlocks(text)), 'a.svg')).toBe(
			note(['Before', '', '![[a.svg]]', '<!--', ...fence, '-->', '', 'After', '']),
		);
	});

	it('is found again as finalized, and un-finalizes byte for byte', () => {
		for (const eol of ['\n', '\r\n']) {
			const original = note(
				['- item', '', ...fence.map((l) => (l ? `  ${l}` : l)), '', 'After', ''],
				eol,
			);
			const done = finalizeBlock(original, only(findTikzBlocks(original)), 'a.svg');
			const span = only(findTikzBlocks(done));
			expect(span.finalized).toBe(true);
			expect(sliceOf(done, span)).toBe(
				note(['  ![[a.svg]]', '  <!--', ...fence.map((l) => (l ? `  ${l}` : l)), '  -->'], eol),
			);
			expect(unfinalizeBlock(done, span)).toBe(original);
		}
	});

	it('is still found, undone and repaired in a %% comment, where 0.2.x put it', () => {
		const old = note(['Before', '', '![[a.svg]]', '%%', ...fence, '%%', '', 'After', '']);
		const span = only(findTikzBlocks(old));
		expect(span.finalized).toBe(true);
		expect(unfinalizeBlock(old, span)).toBe(text);
		expect(finalizeBlock(old, span, 'b.svg')).toBe(
			note(['Before', '', '![[b.svg]]', '<!--', ...fence, '-->', '', 'After', '']),
		);
	});

	it('keeps the %% comment for TeX with --> in it, which would end an HTML one', () => {
		const arrow = ['```tikz', '\\draw (0,0) edge[-->] (1,1);', '```'];
		const source = note(arrow);
		expect(finalizeBlock(source, only(findTikzBlocks(source)), 'a.svg')).toBe(
			note(['![[a.svg]]', '%%', ...arrow, '%%']),
		);
	});

	it('refuses TeX with both, which neither comment can hold', () => {
		const both = note(['```tikz', '%% axes', '\\draw (0,0) edge[-->] (1,1);', '```', '', ...fence]);
		const [first, second] = findTikzBlocks(both) as [TikzBlockSpan, TikzBlockSpan];
		expect(canFinalize(both, first)).toBe(false);
		expect(() => finalizeBlock(both, first, 'a.svg')).toThrow(/both/);
		expect(canFinalize(both, second)).toBe(true);
	});

	it('refuses TeX with %% and --!> in it, where a browser ends an HTML comment too', () => {
		const bang = ['```tikz', '%% axes --!> more', '\\draw (0,0);', '```'];
		const text = note(bang);
		expect(canFinalize(text, only(findTikzBlocks(text)))).toBe(false);
		// Without the %%, the other comment holds it.
		const plain = note(['```tikz', '% axes --!> more', '\\draw (0,0);', '```']);
		expect(finalizeBlock(plain, only(findTikzBlocks(plain)), 'a.svg')).toContain('![[a.svg]]\n%%\n');
		// 0.3.0 wrote such a region, and Obsidian's sections run to the -->, so it can still be undone.
		const written = note(['![[a.svg]]', '<!--', ...bang, '-->']);
		const span = only(findTikzBlocks(written));
		expect(span.finalized).toBe(true);
		expect(unfinalizeBlock(written, span)).toBe(text);
	});

	it('refuses where a list item left open above would take the comment in', () => {
		const text = note(['1. ```tikz', ...fence]);
		const span = only(findTikzBlocks(text));
		expect(canFinalize(text, span)).toBe(false);
		expect(() => finalizeBlock(text, span, 'a.svg')).toThrow(/found again/);
		// Directly under a footnote, which the embed and the comment's opening would become part of.
		const footnote = note(['Text[^1].', '', '[^1]: A note.', ...fence, '', 'After']);
		expect(canFinalize(footnote, only(findTikzBlocks(footnote)))).toBe(false);
		const apart = note(['[^1]: A note.', '', ...fence]);
		expect(canFinalize(apart, only(findTikzBlocks(apart)))).toBe(true);
		// And a fence that is never closed, which used to stop Finalize for the whole note.
		const open = note(['```tikz', '\\draw (0,0);']);
		expect(canFinalize(open, only(findTikzBlocks(open)))).toBe(false);
	});
});

describe('findTikzBlocks: HTML comments', () => {
	const fence = ['```tikz', '\\draw (0,0);', '```'];

	it('does not report a fence inside one, which does not render', () => {
		expect(findTikzBlocks(note(['<!--', ...fence, '-->', '']))).toEqual([]);
		expect(findTikzBlocks(note(['<!-- the old one', ...fence, 'and why -->', '']))).toEqual([]);
		// Not even a finalized region's: the embed is not in front of this one.
		expect(findTikzBlocks(note(['![[a.svg]]', '', '<!--', ...fence, '-->']))).toEqual([]);
	});

	it('reads on after the first -->, wherever it is', () => {
		for (const comment of [['<!-- x -->'], ['<!--', 'x', '-->'], ['<!-- x', '', 'y --> z']]) {
			const text = note([...comment, ...fence, '']);
			expect(sliceOf(text, only(findTikzBlocks(text))), comment.join(' | ')).toBe(note(fence));
		}
	});

	it('does not take indented code for one, but does in a list item', () => {
		// Four columns in, `<!--` is code, and the diagrams after it render.
		for (const indent of ['    ', '\t']) {
			const code = note(['Put this in:', '', `${indent}<!-- begin`, '', ...fence, '']);
			expect(findTikzBlocks(code), JSON.stringify(indent)).toHaveLength(1);
			const list = note(['- item', `${indent}- nested`, '', `${indent}  <!-- begin`, '', ...fence, '']);
			expect(findTikzBlocks(list), JSON.stringify(indent)).toEqual([]);
		}
	});

	it('takes <!--> and <!---> for whole comments, as Reading view does', () => {
		for (const comment of ['<!-->', '<!--->', '<!---->'])
			expect(findTikzBlocks(note([comment, '', ...fence, ''])), comment).toHaveLength(1);
	});

	it('leaves alone an embed of something else over a commented-out diagram', () => {
		for (const embed of ['![[photo.png|300]]', '![[Lecture 3.pdf#page=4]]', '![[note]]'])
			expect(findTikzBlocks(note([embed, '<!--', ...fence, '-->', ''])), embed).toEqual([]);
		for (const embed of ['![[a.svg|300]]', '![[img/A b.SVG]]'])
			expect(findTikzBlocks(note([embed, '<!--', ...fence, '-->', '']))[0]?.finalized, embed).toBe(
				true,
			);
	});

	it('takes an unclosed one to hide the rest of the note', () => {
		expect(findTikzBlocks(note(['<!--', 'x', '', ...fence, '']))).toEqual([]);
	});

	it('does not call a region finalized whose comment opens one way and closes the other', () => {
		for (const [open, close] of [
			['%%', '-->'],
			['<!--', '%%'],
		] as const) {
			const text = note(['![[a.svg]]', open, ...fence, close, '']);
			expect(findTikzBlocks(text).filter((b) => b.finalized)).toEqual([]);
		}
	});
});

describe('unfinalizeBlock', () => {
	it('round-trips byte for byte, surrounding content and trailing newline included', () => {
		const original = note([
			'# Note',
			'',
			'before',
			'',
			'```tikz',
			'\\draw (0,0) -- (1,1);',
			'```',
			'',
			'after',
			'',
		]);
		const finalized = finalizeBlock(original, only(findTikzBlocks(original)), 'd.svg');

		expect(unfinalizeBlock(finalized, only(findTikzBlocks(finalized)))).toBe(original);
	});

	it('round-trips a note that does not end with a newline', () => {
		const original = note(['```tikz', '\\draw (0,0);', '```']);
		const finalized = finalizeBlock(original, only(findTikzBlocks(original)), 'd.svg');

		expect(finalized.endsWith('%%')).toBe(true);
		expect(unfinalizeBlock(finalized, only(findTikzBlocks(finalized)))).toBe(original);
	});

	it('round-trips a block whose body contains %% and backtick runs', () => {
		const original = note([
			'````tikz',
			'%% TeX comment',
			'\\node {```};',
			'',
			'\\draw (0,0);',
			'````',
			'',
		]);
		const finalized = finalizeBlock(original, only(findTikzBlocks(original)), 'd.svg');

		expect(unfinalizeBlock(finalized, only(findTikzBlocks(finalized)))).toBe(original);
	});

	it('round-trips an indented block in a list item', () => {
		const original = note(['1. step', '   ```tikz', '   \\draw (0,0);', '   ```', '2. step', '']);
		const finalized = finalizeBlock(original, only(findTikzBlocks(original)), 'd.svg');

		expect(unfinalizeBlock(finalized, only(findTikzBlocks(finalized)))).toBe(original);
	});

	it('leaves the note alone when the span is not finalized', () => {
		const text = note(['```tikz', '\\draw (0,0);', '```', '']);
		expect(unfinalizeBlock(text, only(findTikzBlocks(text)))).toBe(text);
	});

	it('refuses a span that claims to be finalized but is not', () => {
		const text = note(['```tikz', '\\draw (0,0);', '```', '']);
		const lying = { ...only(findTikzBlocks(text)), finalized: true };

		expect(() => unfinalizeBlock(text, lying)).toThrow();
	});
});

describe('several blocks in one note', () => {
	const original = note([
		'# Two diagrams',
		'',
		'```tikz',
		'\\draw (0,0) -- (1,0);',
		'```',
		'',
		'between',
		'',
		'~~~tikz',
		'\\draw (0,0) -- (0,1);',
		'~~~',
		'',
		'end',
		'',
	]);

	it('finalizing the second leaves the first byte for byte where it was', () => {
		const blocks = findTikzBlocks(original);
		expect(blocks).toHaveLength(2);

		const out = finalizeBlock(original, blocks[1] as TikzBlockSpan, 'second.svg');

		// Everything up to the second block is untouched, which is the property that lets a caller
		// walk the array back-to-front without re-scanning.
		expect(out.slice(0, (blocks[1] as TikzBlockSpan).start)).toBe(
			original.slice(0, (blocks[1] as TikzBlockSpan).start),
		);
		expect(out).toContain('```tikz\n\\draw (0,0) -- (1,0);\n```');
		expect(out).toContain('![[second.svg]]');
	});

	it('finalizes both back-to-front and un-finalizes back to the original', () => {
		let text = original;
		const blocks = findTikzBlocks(text);
		for (let i = blocks.length - 1; i >= 0; i--) {
			text = finalizeBlock(text, blocks[i] as TikzBlockSpan, `d${i}.svg`);
		}

		const finalizedSpans = findTikzBlocks(text);
		expect(finalizedSpans.map((s) => s.finalized)).toEqual([true, true]);
		expect(text).toContain('![[d0.svg]]');
		expect(text).toContain('![[d1.svg]]');

		for (let i = finalizedSpans.length - 1; i >= 0; i--) {
			text = unfinalizeBlock(text, finalizedSpans[i] as TikzBlockSpan);
		}
		expect(text).toBe(original);
	});

	it('re-scanning after each edit is equivalent to walking back-to-front', () => {
		let text = original;
		for (;;) {
			const next = findTikzBlocks(text).find((s) => !s.finalized);
			if (!next) break;
			text = finalizeBlock(text, next, 'd.svg');
		}

		expect(findTikzBlocks(text).map((s) => s.finalized)).toEqual([true, true]);
	});
});

describe('CRLF', () => {
	const crlf = note(['# Note', '', '```tikz', '\\draw (0,0) -- (1,1);', '```', '', 'tail', ''], '\r\n');

	it('keeps offsets exact and carries the terminators into the source', () => {
		const span = only(findTikzBlocks(crlf));

		expect(sliceOf(crlf, span)).toBe('```tikz\r\n\\draw (0,0) -- (1,1);\r\n```');
		expect(span.source).toBe('\\draw (0,0) -- (1,1);\r\n');
	});

	it('writes CRLF into the region it inserts and round-trips byte for byte', () => {
		const finalized = finalizeBlock(crlf, only(findTikzBlocks(crlf)), 'd.svg');

		expect(finalized).toBe(
			note(
				[
					'# Note',
					'',
					'![[d.svg]]',
					'%%',
					'```tikz',
					'\\draw (0,0) -- (1,1);',
					'```',
					'%%',
					'',
					'tail',
					'',
				],
				'\r\n',
			),
		);
		expect(unfinalizeBlock(finalized, only(findTikzBlocks(finalized)))).toBe(crlf);
	});

	it('follows the block being edited when a note mixes endings', () => {
		// A synced vault or a `core.autocrlf` checkout produces exactly this: LF prose around a
		// CRLF block, or the reverse. Splicing the note-wide majority would leave a stray \r or a
		// lone \n in the middle of the region.
		const mixed = '# Note\n\n```tikz\r\n\\draw (0,0);\r\n```\n\ntail\n';
		const out = finalizeBlock(mixed, only(findTikzBlocks(mixed)), 'd.svg');

		expect(out).toContain('![[d.svg]]\r\n%%\r\n```tikz');
		expect(unfinalizeBlock(out, only(findTikzBlocks(out)))).toBe(mixed);
	});
});

// -------------------------------------------------------------------------------------------

describe('documented divergences', () => {
	it('does not report a fence inside a blockquote', () => {
		// Deliberate, and worth pinning: recognising `> ```tikz` means reproducing lazy
		// continuation to know where the quote ends, and a wrong answer writes the embed OUTSIDE
		// the quote it belongs to. Finding nothing is the safe failure; if this ever starts
		// returning a span, the offsets have to be proven against the quote first. The commands
		// that only read the diagram find it with findTikzBlockAt, and write nothing.
		const text = note(['> ```tikz', '> \draw (0,0);', '> ```', '']);
		expect(findTikzBlocks(text)).toEqual([]);
	});

	it('does not report a fence that opens on its list item marker line', () => {
		// Its embed would have to take the fence's place on the marker's line, and un-finalize put
		// the fence back there: a rewrite of its own, for a rare shape. findTikzBlockAt finds it.
		const text = note(['1. ```tikz', '   \\draw (0,0);', '   ```', '']);
		expect(findTikzBlocks(text)).toEqual([]);
	});

	it('does not see a tikz fence quoted inside a fence that opens on a list marker line', () => {
		// The marker-line fence used to be read as prose, so the example inside it was a block of
		// its own, and Finalize would have replaced it with a picture.
		const text = note(['- ````markdown', '  ```tikz', '  \\draw (0,0);', '  ```', '  ````', '']);
		expect(findTikzBlocks(text)).toEqual([]);
		expect(findTikzBlockAt(text, text.indexOf('draw'))).toBeNull();
	});
});

describe("a fence on a list item's marker line ends with its item", () => {
	// Reading view reads such a fence as part of its list item, so one with no closer inside the
	// item ends where the item does, and the diagrams after it render. The scanner ran it on to the
	// next closing fence, past them, and Finalize skipped them while the commands said the cursor
	// was in no block. `reading` is what Obsidian 1.14.4's own Reading view parser hands the
	// processor for each tikz block, in order; `finalized` the blocks Finalize may rewrite.
	const CASES: ReadonlyArray<{ name: string; text: string; reading: string[]; finalized: string[] }> = [
		{
			name: 'an item that starts with ``` and has no closer',
			text: '- ``` starts a code block in Markdown\n- next item\n\n```tikz\n\\draw (0,0) -- (1,1);\n```\n',
			reading: ['\\draw (0,0) -- (1,1);'],
			finalized: ['\\draw (0,0) -- (1,1);'],
		},
		{
			name: 'a tikz fence left open, then the next item',
			text: '- ```tikz\n  \\draw (0,0);\n- next\n\n```tikz\n\\draw (1,1);\n```\n',
			reading: ['\\draw (0,0);', '\\draw (1,1);'],
			finalized: ['\\draw (1,1);'],
		},
		{
			name: 'a numbered line that continues a paragraph',
			text: 'Some text\n2. ```\n```tikz\n\\draw (0,0);\n```\n',
			reading: ['\\draw (0,0);'],
			finalized: ['\\draw (0,0);'],
		},
		{
			name: 'a heading under the item',
			text: '- ```tikz\n  \\draw (0,0);\n# Heading\n```tikz\n\\draw (1,1);\n```\n',
			reading: ['\\draw (0,0);', '\\draw (1,1);'],
			finalized: ['\\draw (1,1);'],
		},
		{
			name: 'a nested item, then its sibling',
			text: '- a\n  - ```tikz\n    \\draw (0,0);\n  - b\n\n```tikz\n\\draw (1,1);\n```\n',
			reading: ['\\draw (0,0);', '\\draw (1,1);'],
			finalized: ['\\draw (1,1);'],
		},
		{
			name: 'an item in a blockquote',
			text: '> - ```tikz\n>   \\draw (0,0);\n> - next\n>\n> ```tikz\n> \\draw (1,1);\n> ```\n',
			reading: ['\\draw (0,0);', '\\draw (1,1);'],
			finalized: [],
		},
		{
			name: 'a task item, then the next task',
			text: '- [ ] ```tikz\n  \\draw (0,0);\n- [ ] next\n\n```tikz\n\\draw (1,1);\n```\n',
			reading: ['\\draw (0,0);', '\\draw (1,1);'],
			finalized: ['\\draw (1,1);'],
		},
		{
			name: 'a blank line, then text at the margin',
			text: '- ```tikz\n  \\draw (0,0);\n\nafter\n\n```tikz\n\\draw (1,1);\n```\n',
			reading: ['\\draw (0,0);', '\\draw (1,1);'],
			finalized: ['\\draw (1,1);'],
		},
		{
			name: 'the end of the note, after blank lines',
			text: '- ```tikz\n  \\draw (0,0);\n\n\n',
			reading: ['\\draw (0,0);'],
			finalized: [],
		},
		{
			// Not a closer: it is left of the item's content, so it ends the item and opens a fence of
			// its own, which runs to the end of the note and takes the block below with it.
			name: 'a closing fence at the margin',
			text: '- ```tikz\n  \\draw (0,0);\n```\n\n```tikz\n\\draw (2,2);\n```\n',
			reading: ['\\draw (0,0);'],
			finalized: [],
		},
		// What Reading view keeps in the item, the block keeps too: a line at the margin straight
		// under the item's text, a blank line followed by more of the item, and lines indented with
		// a tab, which reaches past the item's two columns.
		{
			name: 'a line at the margin that continues the item',
			text: '- ```tikz\n  \\draw (0,0);\nlazy\n  ```\n\n```tikz\n\\draw (1,1);\n```\n',
			reading: ['\\draw (0,0);\nlazy', '\\draw (1,1);'],
			finalized: ['\\draw (1,1);'],
		},
		{
			name: 'a blank line inside the item',
			text: '- ```tikz\n  \\draw (0,0);\n\n  \\draw (1,1);\n  ```\n',
			reading: ['\\draw (0,0);\n\n\\draw (1,1);'],
			finalized: [],
		},
		{
			name: 'an item continued with tabs',
			text: '- ```tikz\n\t\\draw (0,0);\n\t```\n- next\n',
			reading: ['\\draw (0,0);'],
			finalized: [],
		},
	];

	/** Every block the commands find, wherever the cursor is, in the order of the note. */
	function everyBlockAt(text: string): string[] {
		const byStart = new Map<number, string>();
		for (let offset = 0; offset <= text.length; offset++) {
			const span = findTikzBlockAt(text, offset);
			if (span) byStart.set(span.start, asProcessorSource(span.source));
		}
		return [...byStart.values()];
	}

	for (const { name, text, reading, finalized } of CASES) {
		it(`finds what Reading view renders: ${name}`, () => {
			expect(everyBlockAt(text)).toEqual(reading);
			expect(findTikzBlocks(text).map((s) => asProcessorSource(s.source))).toEqual(finalized);
		});
	}
});

describe('a diagram in a list item', () => {
	// The finalized shapes below were run through Obsidian 1.14.4's Reading view parser: the embed
	// stays in the item's paragraph, the %% comment is a block of the same item, and the item after
	// it is still an item of the same list.
	const CASES: ReadonlyArray<readonly [string, string[], string[]]> = [
		[
			'a bullet item',
			['- The square:', '  ```tikz', '  \\draw (0,0) rectangle (2,2);', '  ```', '- Next.', ''],
			[
				'- The square:',
				'  ![[d.svg]]',
				'  %%',
				'  ```tikz',
				'  \\draw (0,0) rectangle (2,2);',
				'  ```',
				'  %%',
				'- Next.',
				'',
			],
		],
		[
			'an item indented with a tab',
			[
				'- The circle:',
				'\t```tikz',
				'\t\\begin{tikzpicture}',
				'\t\t\\draw (0,0) circle (1);',
				'\t\\end{tikzpicture}',
				'\t```',
				'- Next.',
				'',
			],
			[
				'- The circle:',
				'\t![[d.svg]]',
				'\t%%',
				'\t```tikz',
				'\t\\begin{tikzpicture}',
				'\t\t\\draw (0,0) circle (1);',
				'\t\\end{tikzpicture}',
				'\t```',
				'\t%%',
				'- Next.',
				'',
			],
		],
		[
			'a numbered item',
			[
				'1. First.',
				'2. The axis:',
				'   ```tikz',
				'   \\draw[->] (0,0) -- (3,0);',
				'   ```',
				'3. Last.',
				'',
			],
			[
				'1. First.',
				'2. The axis:',
				'   ![[d.svg]]',
				'   %%',
				'   ```tikz',
				'   \\draw[->] (0,0) -- (3,0);',
				'   ```',
				'   %%',
				'3. Last.',
				'',
			],
		],
		[
			'an item nested two deep',
			['- Outer', '  - Inner:', '    ```tikz', '    \\node[draw] {A};', '    ```', '  - Sibling', ''],
			[
				'- Outer',
				'  - Inner:',
				'    ![[d.svg]]',
				'    %%',
				'    ```tikz',
				'    \\node[draw] {A};',
				'    ```',
				'    %%',
				'  - Sibling',
				'',
			],
		],
	];

	for (const [name, lines, finalizedLines] of CASES) {
		it(`stays inside ${name} when finalized, and un-finalizes byte for byte`, () => {
			const original = note(lines);
			const span = only(findTikzBlocks(original));
			const finalized = finalizeBlock(original, span, 'd.svg');

			expect(finalized).toBe(note(finalizedLines));
			const back = only(findTikzBlocks(finalized));
			expect(back.finalized).toBe(true);
			expect(back.source).toBe(span.source);
			expect(unfinalizeBlock(finalized, back)).toBe(original);
		});
	}

	it('round-trips several items of a CRLF note, finalized back to front', () => {
		const original = note(
			[
				'1. First:',
				'   ```tikz',
				'   \\draw (0,0) -- (1,0);',
				'   ```',
				'2. Second:',
				'\t```tikz',
				'\t\\draw (0,0) -- (0,1);',
				'\t```',
				'',
			],
			'\r\n',
		);
		let text = original;
		const blocks = findTikzBlocks(text);
		expect(blocks).toHaveLength(2);
		for (let i = blocks.length - 1; i >= 0; i--) {
			text = finalizeBlock(text, blocks[i] as TikzBlockSpan, `d${i}.svg`);
		}

		expect(text).toContain('\r\n   ![[d0.svg]]\r\n   %%\r\n   ```tikz');
		expect(text).toContain('\r\n\t![[d1.svg]]\r\n\t%%\r\n\t```tikz');
		const finalized = findTikzBlocks(text);
		expect(finalized.map((s) => s.finalized)).toEqual([true, true]);
		for (let i = finalized.length - 1; i >= 0; i--) {
			text = unfinalizeBlock(text, finalized[i] as TikzBlockSpan);
		}
		expect(text).toBe(original);
	});
});

describe('round trip over generated notes', () => {
	// The scanner's hard cases are combinations, not single lines: a comment that opens just
	// before a fence, a fence that closes on the line a comment wanted, a CRLF note with no
	// trailing newline. Enumerating them by hand misses the one nobody thought of, so the
	// requirement is asserted directly over a generated corpus: finalize every block, re-scan,
	// un-finalize every block, get the original bytes back.
	const VOCAB = [
		'prose',
		'',
		'# heading',
		'%%',
		'%% note to self',
		'![[a.svg]]',
		'![[b.svg|300]]',
		'```tikz',
		'```',
		'````tikz',
		'````',
		'~~~tikz',
		'~~~',
		'```js',
		'  ```tikz',
		'  ```',
		'\draw (0,0);',
		'\node {```};',
		'> ```tikz',
		'- item',
		'1. ```tikz',
		'%%  ',
	];

	/** A seeded LCG: the corpus has to be the same on every machine and every run. */
	function lcg(seed: number): () => number {
		let s = seed >>> 0;
		return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
	}

	it('finalizing every block and un-finalizing every block is the identity', () => {
		const rand = lcg(20240607);
		let exercised = 0;

		for (let n = 0; n < 3000; n++) {
			const lineCount = 1 + Math.floor(rand() * 12);
			const lines: string[] = [];
			for (let k = 0; k < lineCount; k++)
				lines.push(VOCAB[Math.floor(rand() * VOCAB.length)] as string);
			const eol = rand() < 0.25 ? '\r\n' : '\n';
			const original = lines.join(eol) + (rand() < 0.5 ? eol : '');

			const blocks = findTikzBlocks(original);
			if (blocks.length === 0 || blocks.some((s) => s.finalized)) continue;

			let text = original;
			let refused = false;
			for (let i = blocks.length - 1; i >= 0; i--) {
				try {
					text = finalizeBlock(text, blocks[i] as TikzBlockSpan, `d${i}.svg`);
				} catch {
					refused = true; // An unterminated fence is refused by design.
					break;
				}
			}
			if (refused) continue;

			const finalizedSpans = findTikzBlocks(text);
			expect(
				finalizedSpans.map((s) => s.finalized),
				JSON.stringify(original),
			).toEqual(blocks.map(() => true));

			for (let i = finalizedSpans.length - 1; i >= 0; i--) {
				text = unfinalizeBlock(text, finalizedSpans[i] as TikzBlockSpan);
			}
			expect(text, JSON.stringify(original)).toBe(original);
			exercised++;
		}

		// Guard against the corpus silently degenerating to notes with no blocks in them.
		expect(exercised).toBeGreaterThan(200);
	});

	it('reports spans that are ordered, non-overlapping and inside the note', () => {
		const rand = lcg(31337);
		for (let n = 0; n < 3000; n++) {
			const lineCount = 1 + Math.floor(rand() * 12);
			const lines: string[] = [];
			for (let k = 0; k < lineCount; k++)
				lines.push(VOCAB[Math.floor(rand() * VOCAB.length)] as string);
			const text = lines.join(rand() < 0.25 ? '\r\n' : '\n');

			let prevEnd = 0;
			for (const span of findTikzBlocks(text)) {
				expect(span.start, JSON.stringify(text)).toBeGreaterThanOrEqual(prevEnd);
				expect(span.start).toBeLessThan(span.end);
				expect(span.end).toBeLessThanOrEqual(text.length);
				prevEnd = span.end;
			}
		}
	});
});
