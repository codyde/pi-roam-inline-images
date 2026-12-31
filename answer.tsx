// An answer's pictures, between its text and its foot (the transcript's `AnswerFoot`): those its text names, else those
// of the turn it ended (what the agent read, made or was given by a tool). The foot is told neither its conversation nor
// its entry: the conversation comes from a mention of the plugin's own type, which the transcript draws with where it
// stands (`WhereMention`, drawn only until it said so); the entry from the row the foot stands in.

import { obj } from "@earendil-works/pi-roam/v1";
import { defineMentionType, type MentionWhere } from "@earendil-works/pi-roam/v1/mentions";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { type AnswerFootProps, MessageMention } from "@earendil-works/pi-roam/v1/web/transcript";
import { createContext, use, useEffect, useEffectEvent, useMemo, useState } from "react";
import { Gallery, useNear } from "./gallery.tsx";
import { type Entry, foldersNamed, picturesNamed, type Source, turnPictures } from "./pictures.ts";
import { inlineImagesPlugin } from "./plugin.ts";

/** Says where the transcript around it shows; never sent, never offered. */
export const WhereMention = defineMentionType(inlineImagesPlugin.id("where"), obj({}));

const Report = createContext<(where: MentionWhere) => void>(() => {});

/** `WhereMention`'s chip: hands on where it is drawn. */
export function WhereChip({ where }: { readonly where: MentionWhere }) {
	const report = use(Report);
	useEffect(() => report(where), [report, where]);
	return null;
}

/** The built-in foot, the answer's pictures above it. */
export function FootWithPictures(props: AnswerFootProps) {
	const { BuiltIn, answer } = props;
	const [element, setElement] = useState<HTMLDivElement | null>(null);
	const near = useNear(element);
	const [where, setWhere] = useState<MentionWhere>();
	return (
		<>
			<div ref={setElement}>
				{near && where === undefined ? (
					<span hidden>
						<Report value={setWhere}>
							<MessageMention label="where" subject={NOTHING} type={WhereMention.name} />
						</Report>
					</span>
				) : null}
				{near && where !== undefined ? (
					<AnswerPictures entry={entryOf(element)} key={answer.key} markdown={answer.markdown} where={where} />
				) : null}
			</div>
			<BuiltIn {...props} />
		</>
	);
}

const NOTHING = {};

/** The entry a transcript's row shows, by the anchor the row carries. */
export function entryOf(element: Element | null): number | undefined {
	const anchor = element?.closest<HTMLElement>("[data-row-key]")?.dataset.scrollAnchor;
	const id = Number(anchor?.match(/^entry:(\d+)$/)?.[1]);
	return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function AnswerPictures(props: {
	readonly markdown: string;
	readonly entry: number | undefined;
	readonly where: MentionWhere;
}) {
	const { markdown, entry, where } = props;
	const named = useMemo(() => picturesNamed(markdown), [markdown]);
	const folders = useMemo(() => foldersNamed(markdown), [markdown]);
	const [none, setNone] = useState(named.length === 0);
	if (!none) return <Gallery folders={folders} none={() => setNone(true)} sources={named} where={where} />;
	return entry === undefined ? null : <TurnPictures entry={entry} where={where} />;
}

/** How far back a turn's pictures are looked for. */
const TURN_ENTRIES = 60;

function TurnPictures({ entry, where }: { readonly entry: number; readonly where: MentionWhere }) {
	const entries = useEntries(where, entry, TURN_ENTRIES);
	const sources = useMemo<readonly Source[]>(() => (entries === undefined ? [] : turnPictures(entries)), [entries]);
	return sources.length === 0 ? null : <Gallery sources={sources} where={where} />;
}

const NO_READ = [] as const;

/** Entry `last` of the conversation and those before it, `limit` in all, newest first; `undefined` until read. */
export function useEntries(where: MentionWhere, last: number, limit: number): readonly Entry[] | undefined {
	const { session, conversation } = where;
	const params = session === undefined || conversation === undefined ? undefined : { session, conversation };
	const hold = useHeld(AgentConversation, params, NO_READ);
	const feed = hold.kind === "ready" ? hold.held.can.read : undefined;
	const action = useAction();
	const run = useEffectEvent(action.overlap);
	const [entries, setEntries] = useState<readonly Entry[]>();
	useEffect(() => {
		if (feed === undefined) return;
		let left = false;
		// An id the row carries is an entry's own.
		const maxEntry = last as Parameters<typeof feed.entries>[0]["maxEntry"];
		void run((ctx) => feed.entries({ maxEntry, order: "descending", limit }, ctx)).then((result) => {
			// A page comes newest last, whichever order asked for it.
			if (!left && result.kind === "done") setEntries((result.value.items as readonly Entry[]).toReversed());
		});
		return () => {
			left = true;
		};
	}, [feed, last, limit]);
	return entries;
}
