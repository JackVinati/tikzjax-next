/** Lines `from` to `to` of `text`, both included; fewer when the text ends first. */
export function linesOf(text: string, from: number, to: number): string[] {
	const lines: string[] = [];
	let start = 0;
	for (let line = 0; line <= to; line++) {
		const end = text.indexOf('\n', start);
		if (line >= from) lines.push(text.slice(start, end === -1 ? text.length : end));
		if (end === -1) break;
		start = end + 1;
	}
	return lines;
}
