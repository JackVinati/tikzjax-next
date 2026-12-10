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
 * missing: it watches the note, and draws the diagram in its own place once the block is not kept any
 * more.
 */

/** How long after the last keystroke the note is looked at again. */
const SETTLE_MS = 300;

export interface KeptSourceDeps {
	app: App;
	timers: QueueTimers;
	/** Draw the block in `el` as any other, now that it is one. */
	draw: () => Promise<void>;
}

/**
 * The attachment above a finalized block, as its embed names it. Null for a block that is not
 * finalized, or whose attachment is not in the vault, where the source is all there is to show.
 * Undefined when there is no telling: the context knows no section for `el`.
 */
export function attachmentOver(
	app: App,
	el: HTMLElement,
	ctx: MarkdownPostProcessorContext,
): string | null | undefined {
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
	private readonly attachment: string;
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
		this.containerEl.createDiv({ cls: 'tikzjax-kept', text: STRINGS.keptSource(this.attachment) });
		const { workspace } = this.deps.app;
		const ref = workspace.on('editor-change', () => this.lookLater());
		this.register(() => workspace.offref(ref));
		this.register(() => this.cancel());
	}

	private lookLater(): void {
		this.cancel();
		this.timer = this.deps.timers.setTimeout(() => {
			this.timer = null;
			if (attachmentOver(this.deps.app, this.containerEl, this.ctx) !== null) return;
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
