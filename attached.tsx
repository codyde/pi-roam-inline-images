// The pictures a person's messages mention, attached or named, under their bubbles. The transcript has no place for a
// plugin there, so a part of the conversation's composer, which knows the conversation and draws nothing itself, finds
// the sent messages with a picture file's chip and draws into an element of its own at the end of each one's row.

import type { MentionWhere } from "@earendil-works/pi-roam/v1/mentions";
import { createPortal } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useMemo, useState } from "react";
import { entryOf, useEntries } from "./answer.tsx";
import { Gallery, useNear } from "./gallery.tsx";
import { FILE_MENTION, isPicture, messagePictures } from "./pictures.ts";

/** A message's element for its pictures, and its entry. */
type Spot = { readonly entry: number; readonly host: HTMLElement };

const CHIPS = `[data-transcript-user] [data-mention-type="${FILE_MENTION}"] [data-file-chip="said"]`;
const HOST = "data-inline-images-message";

/** The composer's part (see the file's head). */
export function AttachedPictures({ where }: ComposerButtonProps) {
	const [mark, setMark] = useState<HTMLElement | null>(null);
	const [spots, setSpots] = useState<readonly Spot[]>([]);
	const inSession = where.session !== undefined && where.conversation !== undefined;
	useEffect(() => {
		if (mark === null || !inSession) return;
		const transcript = transcriptOf(mark);
		if (transcript === undefined) return;
		let frame = 0;
		const look = () => {
			frame = 0;
			setSpots((before) => {
				const now = spotsIn(transcript);
				return now.length === before.length && now.every((spot, at) => spot.host === before[at]?.host)
					? before
					: now;
			});
		};
		look();
		const watch = new MutationObserver(() => {
			if (frame === 0) frame = requestAnimationFrame(look);
		});
		watch.observe(transcript, { childList: true, subtree: true });
		return () => {
			watch.disconnect();
			cancelAnimationFrame(frame);
			for (const host of transcript.querySelectorAll(`[${HOST}]`)) host.remove();
			setSpots([]);
		};
	}, [mark, inSession]);
	return (
		<>
			<span hidden ref={setMark} />
			{spots.map(({ entry, host }) =>
				createPortal(<MessagePictures entry={entry} host={host} where={where} />, host, String(entry)),
			)}
		</>
	);
}

/** The view around `mark`'s composer that holds its transcript, which may come later than the composer. */
function transcriptOf(mark: HTMLElement): HTMLElement | undefined {
	return mark.closest<HTMLElement>("[data-attach-drop]") ?? undefined;
}

/** The sent messages below `transcript` with a picture's chip, each with its element, made at its row's end. */
function spotsIn(transcript: HTMLElement): readonly Spot[] {
	const spots = new Map<number, Spot>();
	for (const chip of transcript.querySelectorAll<HTMLElement>(CHIPS)) {
		if (!isPicture(chip.textContent ?? "")) continue;
		const entry = entryOf(chip);
		const row = chip.closest<HTMLElement>("[data-row-key]");
		if (entry === undefined || row === null || spots.has(entry)) continue;
		let host = row.querySelector<HTMLElement>(`:scope > [${HOST}]`);
		if (host === null) {
			host = document.createElement("div");
			host.setAttribute(HOST, "");
			row.append(host);
		}
		spots.set(entry, { entry, host });
	}
	return [...spots.values()];
}

function MessagePictures(props: { readonly entry: number; readonly host: HTMLElement; readonly where: MentionWhere }) {
	return useNear(props.host) ? <Mentioned {...props} /> : null;
}

function Mentioned(props: { readonly entry: number; readonly host: HTMLElement; readonly where: MentionWhere }) {
	const { entry, host, where } = props;
	const [read] = useEntries(where, entry, 1) ?? [];
	const sources = useMemo(() => (read === undefined ? [] : messagePictures(read)), [read]);
	const own = host.parentElement?.querySelector('[data-transcript-user="own"]') !== null;
	return sources.length === 0 ? null : <Gallery align={own ? "end" : "start"} sources={sources} where={where} />;
}
