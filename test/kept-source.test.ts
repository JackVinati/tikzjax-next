// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';
import type { MarkdownPostProcessorContext, MarkdownSectionInformation } from 'obsidian';
import { installObsidianDom } from './stubs/obsidian-dom';
import { Component } from './stubs/obsidian';
import { processorDeps } from './stubs/processor';
import { fakeApp } from './stubs/vault';
import { livePreviewWidget } from './support/obsidian-blocks';
import { createProcessor } from '../src/block/processor';
import { embedOver, finalizeBlock, findTikzBlocks, type TikzBlockSpan } from '../src/note/finalize';

beforeAll(() => {
	installObsidianDom(window as unknown as Window & typeof globalThis);
});

const FENCE = '```tikz\n\\draw (0,0) circle (1);\n```';
const PLAIN = `Before\n\n${FENCE}\n\nAfter\n`;
const FINALIZED = finalizeBlock(PLAIN, findTikzBlocks(PLAIN)[0] as TikzBlockSpan, 'a.svg');

/** A block handed to the processor as Live Preview does, in a note the test can go on editing. */
function livePreview(
	note: string,
	files: Record<string, string> = { 'a.svg': '<svg/>' },
	widget = 'cm-embed-block',
) {
	const app = fakeApp(files);
	const { deps, seen, timers } = processorDeps({}, app);
	const now: { section: MarkdownSectionInformation | null } = { section: livePreviewWidget(note).section };
	const el = document.body.createDiv({ cls: widget }).createDiv();
	const parent = new Component();
	parent.load();
	const ctx = {
		sourcePath: 'note.md',
		addChild: (child: Component) => parent.addChild(child),
		getSectionInfo: () => now.section,
	} as unknown as MarkdownPostProcessorContext;
	void createProcessor(deps)(livePreviewWidget(note).source, el, ctx);
	return {
		el,
		parent,
		seen,
		timers,
		app,
		/** Live Preview gives the widget it has to the first block of `text`, for the cursor moving. */
		moved: (text: string) => {
			now.section = livePreviewWidget(text).section;
			document.dispatchEvent(new Event('selectionchange'));
		},
		/** The note becomes `text`, as by typing, and Live Preview keeps the widget it has. */
		edit: (text: string | null) => {
			now.section = text === null ? null : livePreviewWidget(text).section;
			app.edited();
		},
	};
}

/** The turns the processor takes to look for a preamble. */
async function turns(): Promise<void> {
	for (let i = 0; i < 20; i++) await Promise.resolve();
}

const kept = (el: HTMLElement) => el.querySelector('.tikzjax-kept')?.textContent ?? null;

describe('a finalized block in Live Preview', () => {
	it('names the attachment above it instead of drawing the diagram a second time', async () => {
		const block = livePreview(FINALIZED);
		await turns();
		expect(kept(block.el)).toBe('TikZ source of a.svg');
		expect(block.seen).toEqual([]);
	});

	it('is drawn when it is not finalized, or its attachment is gone', async () => {
		for (const block of [livePreview(PLAIN), livePreview(FINALIZED, {})]) {
			await turns();
			expect(kept(block.el)).toBeNull();
			expect(block.seen).toHaveLength(1);
		}
	});

	it('is drawn in its place once the comment around it goes, which nothing else would do', async () => {
		// Live Preview makes a widget again only when the text between the fences changes, so a comment
		// deleted by hand, or a finalize undone, would have left the line where the diagram belongs.
		const block = livePreview(FINALIZED);
		block.edit(FINALIZED.replace('%%\n', ''));
		expect(block.seen).toEqual([]);
		block.timers.advance(1000);
		await turns();
		expect(kept(block.el)).toBeNull();
		expect(block.seen).toHaveLength(1);
		// Once, however the note is edited after.
		block.edit(PLAIN);
		block.timers.advance(1000);
		await turns();
		expect(block.seen).toHaveLength(1);
	});

	it('is drawn where Live Preview gives its widget to an unfinalized copy of the block', async () => {
		// The cursor in the finalized fence, which then shows as text: no edit, and the copy below it has
		// the same code.
		const block = livePreview(FINALIZED);
		block.moved(PLAIN);
		block.timers.advance(1000);
		await turns();
		expect(kept(block.el)).toBeNull();
		expect(block.seen).toHaveLength(1);
	});

	it('is drawn in Reading view, which hands over no fence that is in a comment', async () => {
		const block = livePreview(FINALIZED, { 'a.svg': '<svg/>' }, 'el-pre');
		await turns();
		expect(kept(block.el)).toBeNull();
		expect(block.seen).toHaveLength(1);
	});

	it('follows the attachment as it is renamed, and is drawn once it is deleted', async () => {
		const block = livePreview(FINALIZED);
		block.app.files.set('b.svg', '<svg/>');
		block.edit(FINALIZED.replace('a.svg', 'b.svg'));
		block.timers.advance(1000);
		expect(kept(block.el)).toBe('TikZ source of b.svg');
		block.app.files.delete('b.svg');
		block.app.edited();
		block.timers.advance(1000);
		await turns();
		expect(kept(block.el)).toBeNull();
		expect(block.seen).toHaveLength(1);
	});

	it('stays through edits elsewhere, and where the context loses sight of it', async () => {
		const block = livePreview(FINALIZED);
		for (const text of [`More\n${FINALIZED}`, null]) {
			block.edit(text);
			block.timers.advance(1000);
			await turns();
			expect(kept(block.el)).toBe('TikZ source of a.svg');
		}
		expect(block.seen).toEqual([]);
	});

	it('stops watching with the note', () => {
		const block = livePreview(FINALIZED);
		block.edit(PLAIN);
		block.parent.unload();
		expect(block.timers.outstanding).toBe(0);
		block.edit(PLAIN);
		expect(block.timers.outstanding).toBe(0);
		expect(block.seen).toEqual([]);
	});
});

describe('embedOver', () => {
	const region = (embed: string) => `${embed}\n%%\n${FENCE}\n%%`;

	it('reads the file an embed names, without its size, alias or heading', () => {
		expect(embedOver(region('![[a b.svg]]'))).toBe('a b.svg');
		expect(embedOver(region('  ![[img/a.svg|300]]'))).toBe('img/a.svg');
		expect(embedOver(region('![[a.svg#x]]'))).toBe('a.svg');
	});

	it('is null for anything but a finalized region, whole', () => {
		for (const text of [FENCE, region('![[a.svg]]').slice(0, -3), `x\n${region('![[a.svg]]')}`, ''])
			expect(embedOver(text), text).toBeNull();
	});
});
