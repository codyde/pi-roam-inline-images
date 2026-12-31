// Which pictures belong to an answer or a message (pure): the picture files an answer's Markdown names, the ones the
// agent's calls of a turn read or made, and the ones a person's message mentions. Entries are stored data, read as a
// trust boundary: every field is checked before it is used.

import { type JsonValue, lastName } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { inputMentions } from "@earendil-works/pi-roam/v1/harness";
import type { ImageReference } from "@earendil-works/pi-roam/v1/sessions";

/** The files plugin's mention type, as its chips and its mentions name it. */
export const FILE_MENTION = "pi.files.file";

/** Where a picture's bytes are; `key` tells two apart. */
export type Source = { readonly key: string; readonly name: string } & (
	| { readonly kind: "path"; readonly path: string }
	| { readonly kind: "file"; readonly machine: MachineId; readonly path: string }
	| { readonly kind: "entry"; readonly image: ImageReference }
);

/** An entry of a conversation, as far as this reads it. */
export type Entry = {
	readonly kind: string;
	readonly data?: unknown;
	readonly model?: readonly unknown[] | undefined;
};

/** The most pictures one answer or message shows. */
const PICTURES_MAX = 24;

const EXTENSION = "(?:png|jpe?g|gif|webp|avif|bmp|svg)";
const PICTURE = new RegExp(`\\.${EXTENSION}$`, "i");
/** A line or a query after a path (`:12`, `#L12`). */
const AFTER = /(?::\d+(?:[:-]\d+)?|#[^/]*)$/;
const FENCED = /^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\2[^\n]*$|(?![\s\S]))/gm;
/** In order of appearance: a code span; a link's or a picture's address; a bare full or home path. */
const NAMED = new RegExp(
	`\`([^\`\\n]+)\`|\\]\\(\\s*(?:<([^>\\n]+)>|((?:[^()\\s]|\\([^()\\s]*\\))+))[^)\\n]*\\)|(?<![\\w/.:~\`(<])((?:~|[A-Za-z]:)?/[^\\s\`"'<>()|*?]+\\.${EXTENSION})(?![\\w/])`,
	"gi",
);

/** Whether `path` names a picture, by its extension. */
export function isPicture(path: string): boolean {
	return PICTURE.test(path);
}

/** The picture files answer `markdown` names, in order: in code, as a link or a picture, or as a full path. */
export function picturesNamed(markdown: string): readonly Source[] {
	const found = new Map<string, Source>();
	for (const match of markdown.replace(FENCED, "").matchAll(NAMED)) {
		const address = match[2] ?? match[3];
		const path = pathOf(match[1] ?? address ?? match[4] ?? "", address !== undefined);
		if (path !== undefined) add(found, pathSource(path));
	}
	return [...found.values()];
}

/** `written` as a picture's path: no web address, no glob, no command. */
function pathOf(written: string, address: boolean): string | undefined {
	let path = written.trim();
	if (path.startsWith("file://"))
		path = decoded(path.replace(/^file:\/\/(?:localhost)?/, "").replace(/^\/(?=[A-Za-z]:)/, ""));
	else if (/^(?:[a-z][a-z0-9+.-]+:|\/\/|#)/i.test(path)) return undefined;
	else if (address) path = decoded(path);
	path = path.replace(AFTER, "");
	if (!PICTURE.test(path) || /["'<>{}*?|$;\n]/.test(path)) return undefined;
	// A bare extension names nothing. Words before a relative path are a command; a full path may hold spaces.
	if (/^\.\w+$/.test(path)) return undefined;
	if (/\s/.test(path) && !address && !/^(?:~?\/|[A-Za-z]:[\\/])/.test(path)) return undefined;
	return path;
}

function decoded(path: string): string {
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

/** The folders answer `markdown` names, for a picture it then names by its name alone. */
export function foldersNamed(markdown: string): readonly string[] {
	const folders = [...markdown.matchAll(/`([^`\n]*[\\/][^`\n]*)`/g)].flatMap(([, path]) => {
		const folder = path!.slice(0, path!.length - lastName(path!).length);
		return folder === "" || /\s/.test(folder) || folder.includes("://") ? [] : [folder];
	});
	return [...new Set(folders)].slice(0, 3);
}

/**
 * The pictures of the turn an answer ended, oldest first, from `entries` (newest first, the answer's own at its start):
 * what its calls gave back or read or made, and what its notes on the way named.
 */
export function turnPictures(entries: readonly Entry[]): readonly Source[] {
	const turn: Entry[] = [];
	for (const entry of entries) {
		if (entry.kind !== "pi.assistant" && entry.kind !== "pi.tool-result") {
			if (messageOf(entry)?.role === "user") break;
			continue;
		}
		turn.unshift(entry);
	}
	const found = new Map<string, Source>();
	const read = new Map<string, string>();
	for (const entry of turn) {
		const message = messageOf(entry);
		if (message === undefined) continue;
		const parts = Array.isArray(message.content) ? message.content.filter(isRecord) : [];
		if (entry.kind === "pi.assistant") {
			for (const part of parts) {
				if (part.type === "text" && typeof part.text === "string")
					for (const source of picturesNamed(part.text)) add(found, source);
				if (part.type === "toolCall" && isRecord(part.arguments) && typeof part.arguments.path === "string")
					read.set(String(part.id), part.arguments.path);
			}
			continue;
		}
		resultPictures(entry, message, parts, read, found);
	}
	return [...found.values()];
}

/** What one tool result shows: its own pictures, else the files its calls read or made. */
function resultPictures(
	entry: Entry,
	message: Readonly<Record<string, unknown>>,
	parts: readonly Readonly<Record<string, unknown>>[],
	read: ReadonlyMap<string, string>,
	found: Map<string, Source>,
): void {
	const images = parts.filter((part) => part.type === "image" && isRecord(part.ref));
	const path = read.get(String(message.toolCallId));
	for (const image of images) {
		const key = images.length === 1 && path !== undefined ? path : `entry:${JSON.stringify(image.ref)}`;
		const name = path === undefined ? "image" : lastName(path);
		// The feed's own reference (`ImageReference`), made on the worker beside the entry.
		found.set(key, { kind: "entry", key, name, image: image as unknown as ImageReference });
	}
	if (message.toolName === GENERATE) {
		const text = parts.find((part) => part.type === "text")?.text;
		for (const made of pathsOf(parsed(text)?.images)) add(found, pathSource(made));
	}
	const calls = isRecord(message.details) ? message.details.calls : undefined;
	if (entry.kind !== "pi.tool-result" || !Array.isArray(calls)) return;
	for (const call of calls.filter(isRecord)) {
		if (call.status !== "ok") continue;
		if (isRecord(call.subject)) for (const made of pathsOf(call.subject.images)) add(found, pathSource(made));
		// A script that passed on what it read shows it already.
		const opened = call.name === "read" && images.length === 0 ? parsed(call.args)?.path : undefined;
		if (typeof opened === "string" && isPicture(opened)) add(found, pathSource(opened));
	}
}

const GENERATE = "pi__model_tools__tools__generate_images";

/** The picture files a person's message `entry` mentions, attached or named with `@`. */
export function messagePictures(entry: Entry): readonly Source[] {
	const found = new Map<string, Source>();
	const chat = isRecord(entry.data) && Array.isArray(entry.data.mentions) ? entry.data.mentions : [];
	const mentions = entry.kind === "pi.sessions.chat" ? chat : inputMentions(entry);
	for (const mention of mentions) {
		if (!isRecord(mention) || mention.type !== FILE_MENTION || !isRecord(mention.subject)) continue;
		const source = fileSource(mention.subject);
		if (source !== undefined) add(found, source);
	}
	return [...found.values()];
}

/** File mention subject `subject` as a source; `undefined` where it names no picture. */
export function fileSource(subject: unknown): Extract<Source, { kind: "file" }> | undefined {
	if (!isRecord(subject)) return undefined;
	const { machine, path } = subject;
	if (typeof machine !== "string" || typeof path !== "string" || !isPicture(path)) return undefined;
	return { kind: "file", key: `${machine}:${path}`, name: lastName(path), machine: machine as MachineId, path };
}

function pathSource(path: string): Source {
	return { kind: "path", key: path, name: lastName(path), path };
}

function add(found: Map<string, Source>, source: Source): void {
	if (found.size < PICTURES_MAX && !found.has(source.key)) found.set(source.key, source);
}

function pathsOf(images: unknown): readonly string[] {
	if (!Array.isArray(images)) return [];
	return images.flatMap((image) => (isRecord(image) && typeof image.path === "string" ? [image.path] : []));
}

function parsed(text: unknown): Readonly<Record<string, unknown>> | undefined {
	if (typeof text !== "string") return undefined;
	try {
		const value = JSON.parse(text) as JsonValue;
		return isRecord(value) ? value : undefined;
	} catch {
		return undefined;
	}
}

function messageOf(entry: Entry): Readonly<Record<string, unknown>> | undefined {
	const message = entry.model?.[0];
	return isRecord(message) ? message : undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
