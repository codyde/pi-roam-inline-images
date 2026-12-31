// A picture's bytes for the page: a file's through the reader's own `Files` (a path placed first as an answer's chip
// places it), a tool result's through the conversation's feed. What the reader may not read, what isn't there and what
// the browser can't decode is no picture: nothing shows, and the chip in the text still says why when pressed.

import { type Context, type JsonValue, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Files } from "@earendil-works/pi-roam/v1/files";
import type { MentionWhere } from "@earendil-works/pi-roam/v1/mentions";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import type { PathReading } from "@earendil-works/pi-roam/v1/web/mentions";
import { useEffect, useEffectEvent, useState } from "react";
import { fileSource, type Source } from "./pictures.ts";

/** A picture as the page shows it. */
export type Picture = { readonly src: string; readonly width: number; readonly height: number };

/** How the paths of a conversation are read (the files plugin's reader); `undefined` until it is known. */
export type Reading = PathReading<JsonValue> | undefined;

/** Told once a picture loaded, or that there is none (`null`). */
type Loaded = (key: string, picture: Picture | null) => void;

type LoadProps = { readonly where: MentionWhere; readonly loaded: Loaded };

const NO_READ = [] as const;

/** The largest file shown by itself: past it the chip opens it. */
const BYTES_MAX = 40 * 1024 * 1024;

/** Loads `source` while mounted; draws nothing. */
export function Load(
	props: LoadProps & { readonly source: Source; readonly reading: Reading; readonly folders: readonly string[] },
) {
	const { source } = props;
	switch (source.kind) {
		case "path":
			return <LoadPath {...props} name={source.key} path={source.path} />;
		case "file":
			return <LoadFile {...props} machine={source.machine} name={source.key} path={source.path} />;
		case "entry":
			return <LoadEntry {...props} source={source} />;
	}
}

function LoadPath(
	props: LoadProps & {
		readonly name: string;
		readonly path: string;
		readonly reading: Reading;
		readonly folders: readonly string[];
	},
) {
	const { name, path, reading, where } = props;
	const [file, setFile] = useState<{ readonly machine: MachineId; readonly path: string }>();
	const loaded = useEffectEvent(props.loaded);
	const folders = useEffectEvent(() => props.folders);
	useEffect(() => {
		if (reading === undefined) return;
		let left = false;
		reading.check(path, folders()).then(
			(named) => {
				if (left) return;
				const found = named.kind === "found" ? fileSource(named.subject) : undefined;
				if (found === undefined) loaded(name, null);
				else
					setFile((before) => (before?.path === found.path && before.machine === found.machine ? before : found));
			},
			() => left || loaded(name, null),
		);
		return () => {
			left = true;
		};
	}, [reading, path, name]);
	if (file === undefined) return null;
	return <LoadFile loaded={props.loaded} machine={file.machine} name={name} path={file.path} where={where} />;
}

function LoadFile(props: LoadProps & { readonly name: string; readonly machine: MachineId; readonly path: string }) {
	const { name, machine, path, where } = props;
	const hold = useHeld(Files, { workspace: where.workspace, machine }, NO_READ);
	const files = hold.kind === "ready" ? hold.held.plain : undefined;
	useBytes(name, files, hold.kind === "failed" || hold.kind === "unavailable", props.loaded, async (from, ctx) => {
		const info = await from.info({ path }, ctx);
		if (info.kind !== "file" || info.size > BYTES_MAX) return undefined;
		const { url } = await from.download({ path, lasts: "once" }, ctx);
		const response = await fetch(url, { signal: ctx.abortSignal });
		return response.ok ? await response.blob() : undefined;
	});
	return null;
}

function LoadEntry(props: LoadProps & { readonly source: Extract<Source, { kind: "entry" }> }) {
	const { source, where } = props;
	const { session, conversation } = where;
	const params = session === undefined || conversation === undefined ? undefined : { session, conversation };
	const hold = useHeld(AgentConversation, params, NO_READ);
	const feed = hold.kind === "ready" ? hold.held.can.read : undefined;
	useBytes(source.key, feed, hold.kind !== "loading" && feed === undefined, props.loaded, async (from, ctx) => {
		const bytes = await from.image(source.image.ref, ctx);
		return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: source.image.mimeType });
	});
	return null;
}

/** Asks `read` once `from` is there, tells `loaded`, and lets the picture's address go when the caller leaves. */
function useBytes<F>(
	key: string,
	from: F | undefined,
	refused: boolean,
	loaded: Loaded,
	read: (from: F, ctx: Context) => Promise<Blob | undefined>,
): void {
	const action = useAction();
	const run = useEffectEvent(action.overlap);
	const ask = useEffectEvent(read);
	const tell = useEffectEvent(loaded);
	useEffect(() => {
		if (refused) tell(key, null);
		if (from === undefined) return;
		const left = new AbortController();
		let src: string | undefined;
		void run(async (ctx) => {
			const bytes = await ask(from, withAbortSignal(left.signal, ctx));
			return bytes === undefined ? undefined : await decoded(bytes);
		}).then((result) => {
			const picture = result.kind === "done" ? result.value : undefined;
			if (left.signal.aborted) {
				if (picture !== undefined) URL.revokeObjectURL(picture.src);
				return;
			}
			src = picture?.src;
			tell(key, picture ?? null);
		});
		return () => {
			left.abort();
			if (src !== undefined) URL.revokeObjectURL(src);
		};
	}, [from, refused, key]);
}

async function decoded(bytes: Blob): Promise<Picture | undefined> {
	const src = URL.createObjectURL(bytes);
	const image = new Image();
	image.src = src;
	try {
		await image.decode();
	} catch {
		URL.revokeObjectURL(src);
		return undefined;
	}
	// A drawing without a size of its own decodes to none.
	return { src, width: image.naturalWidth || 640, height: image.naturalHeight || 480 };
}
