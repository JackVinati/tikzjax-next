import type { TFile } from 'obsidian';
import { MarkdownView, Notice, type App, type Editor, type Plugin } from 'obsidian';
import {
	findTikzBlockAt,
	findTikzBlocks,
	canFinalize,
	finalizeBlock,
	unfinalizeBlock,
	type TikzBlockSpan,
} from '../note/finalize';
import { freezeSvg } from '../svg/freeze';
import { ZoomModal } from './zoom';
import { STRINGS } from '../ui/strings';
import type { RenderedDiagram } from '../block/processor';

/**
 * Commands. Upstream #21, #33, #95, #97, #104.
 *
 * "Get the diagram out" is the most-asked-for thing on the tracker after rendering itself, and it
 * is also the only answer to Obsidian Publish (#37, #47), which runs no community plugins at all —
 * a committed attachment is the one thing a visitor can ever see.
 */

export interface CommandDeps {
	app: App;
	/** The finished markup for a block's source, or null if it has not been rendered yet. */
	markupFor(source: string, notePath: string): Promise<RenderedDiagram | null>;
	/**
	 * Render every block in a note and resolve once they have all come to rest, or at once when
	 * `signal` aborts. `failed` is every block that did not end up showing its diagram.
	 */
	warmNote(file: TFile, signal: AbortSignal): Promise<{ ok: number; failed: number }>;
	fontCss(): string;
	openDebugView(): Promise<void>;
	/** Have the open notes make their blocks again, once they show the text just written. */
	blocksChanged(file: TFile): void;
}

/** Ink and paper for an exported file: always black on white, whatever the app theme is. */
const EXPORT_INK = '#000000';
const EXPORT_PAPER = '#ffffff';

export function registerCommands(plugin: Plugin, deps: CommandDeps): void {
	const { app } = deps;

	const blockAtCursor = (editor: Editor): TikzBlockSpan | null =>
		findTikzBlockAt(editor.getValue(), editor.posToOffset(editor.getCursor()));

	const frozenFor = async (
		span: TikzBlockSpan,
		notePath: string,
		opaque: boolean,
	): Promise<string | null> => {
		const rendered = await deps.markupFor(span.source, notePath);
		if (rendered === null) return null;
		return freezeSvg(rendered.markup, {
			ink: EXPORT_INK,
			paper: EXPORT_PAPER,
			opaque,
			fontCss: deps.fontCss(),
		});
	};

	plugin.addCommand({
		id: 'copy-svg',
		name: 'Copy the diagram at the cursor as SVG',
		editorCallback: (editor, view) => {
			void (async () => {
				const span = blockAtCursor(editor);
				if (!span) return void new Notice('The cursor is not inside a TikZ block.');
				const svg = await frozenFor(span, view.file?.path ?? '', false);
				if (svg === null) return void new Notice('That diagram has not been rendered yet.');
				await navigator.clipboard.writeText(svg);
				new Notice('Diagram copied as SVG.');
			})();
		},
	});

	plugin.addCommand({
		id: 'save-svg',
		name: 'Save the diagram at the cursor as an SVG file',
		editorCallback: (editor, view) => {
			void (async () => {
				const file = view.file;
				const span = blockAtCursor(editor);
				if (!span || !file) return void new Notice('The cursor is not inside a TikZ block.');

				const svg = await frozenFor(span, file.path, true);
				if (svg === null) return void new Notice('That diagram has not been rendered yet.');

				const path = await app.fileManager.getAvailablePathForAttachment(
					`${file.basename}-diagram.svg`,
					file.path,
				);
				await app.vault.create(path, svg);
				new Notice(`Saved ${path}`);
			})();
		},
	});

	plugin.addCommand({
		id: 'finalize-note',
		name: 'Finalize the diagrams in this note',
		editorCallback: (_editor, view) => {
			void (async () => {
				const file = view.file;
				if (!file) return;
				await finalizeNote(app, file, deps);
			})();
		},
	});

	plugin.addCommand({
		id: 'unfinalize-note',
		name: 'Un-finalize the diagrams in this note',
		editorCallback: (_editor, view) => {
			void (async () => {
				const file = view.file;
				if (!file) return;
				let count = 0;
				await app.vault.process(file, (text) => {
					// Back to front, so an earlier rewrite cannot invalidate a later span's offsets.
					const spans = findTikzBlocks(text).filter((b) => b.finalized);
					count = spans.length;
					let out = text;
					for (const span of spans.reverse()) out = unfinalizeBlock(out, span);
					return out;
				});
				if (count) deps.blocksChanged(file);
				new Notice(count ? `Restored ${count} diagram source(s).` : 'Nothing to un-finalize here.');
			})();
		},
	});

	plugin.addCommand({
		id: 'render-note',
		name: 'Render all diagrams in this note',
		callback: () => {
			void (async () => {
				const file = app.workspace.getActiveViewOfType(MarkdownView)?.file;
				if (!file) return void new Notice('No note is open.');
				// The notice stays up until the run ends, so it carries the way to end it: a note
				// of heavy diagrams can take minutes, and there was no way out but to wait.
				const stop = new AbortController();
				const notice = new Notice(
					createFragment((message) => {
						message.appendText('Rendering diagrams… ');
						message
							.createEl('button', { text: 'Stop' })
							.addEventListener('click', () => stop.abort());
					}),
					0,
				);
				try {
					const { ok, failed } = await deps.warmNote(file, stop.signal);
					notice.hide();
					const total = ok + failed;
					new Notice(
						stop.signal.aborted
							? `Stopped after rendering ${ok} of ${total} diagram(s).`
							: failed
								? `Rendered ${ok} of ${total} diagram(s); the rest did not render.`
								: `Rendered ${ok} diagram(s).`,
					);
				} catch (error) {
					notice.hide();
					new Notice(`Rendering failed: ${String(error)}`);
				}
			})();
		},
	});

	plugin.addCommand({
		id: 'zoom-diagram',
		name: 'Open the diagram at the cursor in a zoom view',
		editorCallback: (editor, view) => {
			void (async () => {
				const span = blockAtCursor(editor);
				if (!span) return void new Notice('The cursor is not inside a TikZ block.');
				const rendered = await deps.markupFor(span.source, view.file?.path ?? '');
				if (rendered === null) return void new Notice('That diagram has not been rendered yet.');
				new ZoomModal(app, rendered.markup, rendered.colors).open();
			})();
		},
	});

	plugin.addCommand({
		id: 'open-diagnostics',
		name: 'Open TikZ diagnostics',
		callback: () => void deps.openDebugView(),
	});
}

/**
 * Finalize every block in a note: render it, write the attachment, rewrite the note.
 *
 * Note-at-a-time and never automatic. It writes attachments AND rewrites the note body, so running
 * it on two devices at once produces a Sync conflict on the note; and it is undoable precisely
 * because the original fence is preserved verbatim rather than regenerated.
 */
async function finalizeNote(app: App, file: TFile, deps: CommandDeps): Promise<void> {
	const text = await app.vault.read(file);
	const spans = findTikzBlocks(text).filter((b) => !b.finalized);

	if (spans.length === 0) {
		new Notice('No diagrams to finalize in this note.');
		return;
	}

	const notice = new Notice(`Finalizing ${spans.length} diagram(s)…`, 0);
	/** `index` is the block's place among `spans`: which block the attachment was rendered from. */
	const written: { index: number; source: string; name: string }[] = [];
	/** Blocks finalize will not take, left as they are before anything is written for them. */
	let refused = 0;

	// Read once for the whole note: every diagram picks its faces out of the same rules.
	const fontCss = deps.fontCss();
	try {
		for (let index = 0; index < spans.length; index++) {
			const span = spans[index];
			if (!span) continue;
			if (!canFinalize(text, span)) {
				refused++;
				continue;
			}
			const rendered = await deps.markupFor(span.source, file.path);
			if (rendered === null) continue;

			const svg = freezeSvg(rendered.markup, {
				ink: EXPORT_INK,
				paper: EXPORT_PAPER,
				opaque: true,
				fontCss,
			});

			const path = await app.fileManager.getAvailablePathForAttachment(
				`${file.basename}-diagram.svg`,
				file.path,
			);
			await app.vault.create(path, svg);
			written.push({ index, source: span.source, name: path.split('/').pop() ?? path });
		}

		let finalized = 0;
		if (written.length > 0) {
			await app.vault.process(file, (current) => {
				// Re-scan against the CURRENT text rather than trusting offsets taken before the
				// attachments were written, then rewrite back to front.
				//
				// Each attachment goes back to the block it was rendered from: the same place among
				// the blocks, with the same source. They used to be paired by position among the
				// RENDERED ones, so with the first diagram in a note unrendered, the second one's
				// picture was embedded above the first. An edit made in the meantime can now cost an
				// embed, never put one on the wrong diagram.
				const fresh = findTikzBlocks(current).filter((b) => !b.finalized);
				let out = current;
				finalized = 0;
				for (let i = written.length - 1; i >= 0; i--) {
					const entry = written[i];
					const span = entry ? fresh[entry.index] : undefined;
					if (!entry || !span || span.source !== entry.source) continue;
					out = finalizeBlock(out, span, entry.name);
					finalized++;
				}
				return out;
			});
		}

		if (finalized > 0) deps.blocksChanged(file);
		notice.hide();
		const said = [
			finalized === spans.length
				? `Finalized ${finalized} diagram(s).`
				: written.length + refused === spans.length
					? `Finalized ${finalized} of ${spans.length}.`
					: `Finalized ${finalized} of ${spans.length}; the rest have not been rendered yet.`,
		];
		// Written as attachments, and then not found in the note again where they were.
		if (finalized < written.length) said.push('The note changed meanwhile: run it again for the rest.');
		if (refused > 0)
			said.push(`Left ${refused} as written: the source cannot be kept in a comment there.`);
		new Notice(said.join(' '));
	} catch (error) {
		notice.hide();
		new Notice(`Finalize failed: ${String(error)}`);
	}
}

export { STRINGS };
