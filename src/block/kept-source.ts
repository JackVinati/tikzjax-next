import { MarkdownRenderChild, type App, type MarkdownPostProcessorContext } from 'obsidian';
import { embedOver } from '../note/finalize';
import { linesOf } from '../note/lines';
import type { QueueTimers } from '../queue/queue';
import { STRINGS } from '../ui/strings';

/**
 * A finalized block in Live Preview (internal/DECISIONS.md D49).
 *
 * Finalize puts a diagram's attachment in the note and keeps the fence under it in a comment. Reading
 * view hides a `%%` comment, but Live Preview still hands the fence in it to the processor, so the
 * diagram showed twice, the attachment and the block, and compiled on every device it was read on.
 * Here one line says whose source it is instead.
 *
 * Live Preview keeps a code block's widget for as long as the text between the fences is the same,
 * whatever becomes of the lines around it (seen in 1.15.1). So when the comment is deleted by hand, or
 * a finalize is undone, nobody makes this block again, and a line that stayed would be a diagram gone
 * missing. Worse, it gives a block any widget with the same text: with the cursor in a finalized fence,
 * which shows as text then, its widget goes to the next copy of the block in the note. So the line
 * watches whatever can change what it stands for, and draws the diagram in its own place once that is a
 * block like any other.
 */

/** How long after the last change the note is looked at again. */
const SETTLE_MS = 100;

export interface KeptSourceDeps {
	app: App;
	timers: QueueTimers;
	/** Draw the block in `el` as any other, now that it is one. */
	draw: () => Promise<void>;
}

/**
 * The attachment above a finalized block in Live Preview, as its embed names it. Null for a block that
 * is not finalized, or whose attachment is not in the vault, where the source is all there is to show;
 * and in Reading view, which never hands over what is in a comment, so that a fence it does hand over
 * is not in one, whatever the lines around it look like. Undefined when there is no telling: the
 * context knows no section for `el`.
 */
export function attachmentOver(
	app: App,
	el: HTMLElement,
	ctx: MarkdownPostProcessorContext,
): string | null | undefined {
	if (el.closest('.cm-embed-block') === null) return null;
	const section = ctx.getSectionInfo(el);
	if (!section) return undefined;
	// The embed and the comment's opening line above the fence, and its closing line below.
	if (section.lineStart < 2) return null;
	const name = embedOver(linesOf(section.text, section.lineStart - 2, section.lineEnd + 1).join('\n'));
	if (name === null || app.metadataCache.getFirstLinkpathDest(name, ctx.sourcePath) === null) return null;
	return name;
}

export class KeptSource extends MarkdownRenderChild {
	private readonly ctx: MarkdownPostProcessorContext;
	private attachment: string;
	private readonly deps: KeptSourceDeps;
	private timer: number | null = null;

	constructor(
		el: HTMLElement,
		ctx: MarkdownPostProcessorContext,
		attachment: string,
		deps: KeptSourceDeps,
	) {
		super(el);
		this.ctx = ctx;
		this.attachment = attachment;
		this.deps = deps;
	}

	override onload(): void {
		const line = this.containerEl.createDiv({ cls: 'tikzjax-kept' });
		line.setText(STRINGS.keptSource(this.attachment));
		const look = (): void => {
			this.lookLater(line);
		};
		const { vault, workspace } = this.deps.app;
		const edited = workspace.on('editor-change', look);
		this.register(() => workspace.offref(edited));
		for (const ref of [vault.on('delete', look), vault.on('rename', look)])
			this.register(() => vault.offref(ref));
		// The cursor moved, in whatever editor of this window.
		const doc = this.containerEl.ownerDocument;
		doc.addEventListener('selectionchange', look);
		this.register(() => doc.removeEventListener('selectionchange', look));
		this.register(() => this.cancel());
	}

	private lookLater(line: HTMLElement): void {
		this.cancel();
		this.timer = this.deps.timers.setTimeout(() => {
			this.timer = null;
			const attachment = attachmentOver(this.deps.app, this.containerEl, this.ctx);
			if (attachment === undefined || attachment === this.attachment) return;
			if (attachment !== null) {
				this.attachment = attachment;
				line.setText(STRINGS.keptSource(attachment));
				return;
			}
			// Its own watch ends with it; the diagram is a child of the same note.
			this.unload();
			this.containerEl.empty();
			void this.deps.draw();
		}, SETTLE_MS);
	}

	private cancel(): void {
		if (this.timer !== null) this.deps.timers.clearTimeout(this.timer);
		this.timer = null;
	}
}
