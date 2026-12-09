import type { App } from 'obsidian';

/**
 * Telling apart the contexts a code block can be rendered in. See internal/DESIGN.md §7.9.
 *
 * Export is the one that matters. Verified in the Obsidian 1.13.7 bundle: `printToPdf` opens
 * `window.open("about:blank", "_blank", "popup,hide=true")` — NOT a WorkspaceWindow, so
 * `workspace.on('window-open')` never fires for it — clones every <style> and <link> from the main
 * head but NOT <script>, forces `theme-light`, renders into `div.print`, then awaits
 * `Promise.all(ctx.promises)` and a hard-coded 200 ms sleep before sending print-to-pdf.
 *
 * The shipped plugin's processor returns void, so that 200 ms is the only wait there is. PDFs
 * therefore contain whichever diagrams happened to be cached already, which is exactly why #45's
 * reporters describe "the first 3 or 4 export" and why clearing the cache makes it worse.
 */

/**
 * Fails OPEN: an unrecognised context is treated as an export and rendered eagerly.
 *
 * The `.print` container is the real signal: printToPdf builds it and puts the note in it before
 * any processor runs. A document the workspace does not know is the fallback, and a pop-out window
 * is one it does know — one of its leaves lives there. It used to be enough for a block to be in
 * any document but the main one, and that took in every pop-out: its blocks rendered at once at
 * the export band, under the export's time limit and past the session's poison set, for as long as
 * the window stayed open.
 *
 * Deliberately not `el.doc !== activeDocument`. `activeDocument` follows focus, so a pop-out window
 * in the background would be misclassified as an export. Failing open costs a little extra
 * compilation; failing closed costs blank PDFs.
 *
 * Takes `app` as a parameter because Obsidian's guidelines and eslint-plugin-obsidianmd both
 * forbid the global `app`.
 */
export function isExportContext(app: App, el: HTMLElement): boolean {
	if (el.closest('.print')) return true;
	try {
		const doc = el.doc;
		if (doc === app.workspace.containerEl.doc) return false;
		let workspaceWindow = false;
		app.workspace.iterateAllLeaves((leaf) => {
			if (leaf.getContainer().doc === doc) workspaceWindow = true;
		});
		return !workspaceWindow;
	} catch {
		return true;
	}
}
