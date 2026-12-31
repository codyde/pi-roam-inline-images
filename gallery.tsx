// Pictures in the chat: one alone at its own size within the column, several side by side at one height; a press opens
// the full-screen viewer over all of them, Back closing it. They load as they come near the screen.

import { Button, IconButton, ImageViewer, type ImageViewerItem } from "@earendil-works/elanor-react";
import type { MentionWhere } from "@earendil-works/pi-roam/v1/mentions";
import { DownloadIcon, useMessages, useRegistry, useSheet } from "@earendil-works/pi-roam/v1/web";
import { MentionTypes } from "@earendil-works/pi-roam/v1/web/mentions";
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import styles from "./gallery.module.css";
import { Load, type Picture, type Reading } from "./load.tsx";
import { messages } from "./messages.ts";
import { FILE_MENTION, type Source } from "./pictures.ts";

/** How many of several pictures show at first. */
const SHOWN = 6;
const SHEET = "pictures";
const NO_FOLDERS: readonly string[] = [];

/** The pictures of `sources` that load; `none` is called once it is known that none does. */
export function Gallery(props: {
	readonly sources: readonly Source[];
	readonly where: MentionWhere;
	readonly folders?: readonly string[];
	readonly align?: "start" | "end";
	readonly none?: () => void;
}) {
	const { sources, where, folders = NO_FOLDERS, align = "start" } = props;
	const { t } = useMessages(messages);
	const [reading, setReading] = useState<Reading>();
	const [loaded, setLoaded] = useState<ReadonlyMap<string, Picture | null>>(new Map());
	const [all, setAll] = useState(false);
	const keep = useCallback((key: string, picture: Picture | null) => {
		setLoaded((before) => new Map(before).set(key, picture));
	}, []);
	const none = useEffectEvent(() => props.none?.());
	const nothing = sources.every((source) => loaded.get(source.key) === null);
	useEffect(() => {
		if (nothing) none();
	}, [nothing]);
	const items = useMemo(
		() =>
			sources.flatMap((source): ImageViewerItem[] => {
				const picture = loaded.get(source.key);
				return picture == null ? [] : [{ ...picture, alt: source.name, filename: source.name }];
			}),
		[sources, loaded],
	);
	const [handle] = useState(() => ImageViewer.createHandle<ImageViewerItem>());
	const shown = all ? items : items.slice(0, SHOWN);
	const reads = sources.some((source) => source.kind === "path");
	return (
		<>
			{reads ? <Reader report={setReading} where={where} /> : null}
			{sources.map((source) => (
				<Load folders={folders} key={source.key} loaded={keep} reading={reading} source={source} where={where} />
			))}
			{items.length === 0 ? null : (
				<div
					className={styles.gallery}
					data-align={align}
					data-inline-images={items.length}
					data-lone={items.length === 1 ? "" : undefined}
				>
					{shown.map((item, index) => (
						<ImageViewer.Trigger
							aria-label={t("show", item.alt)}
							className={styles.picture}
							handle={handle}
							index={index}
							key={item.src}
							pictures={items}
						>
							<img alt={item.alt} draggable={false} height={item.height} src={item.src} width={item.width} />
						</ImageViewer.Trigger>
					))}
					{shown.length === items.length ? null : (
						<Button density="compact" hierarchy="secondary" onClick={() => setAll(true)}>
							{t("more", items.length - shown.length)}
						</Button>
					)}
				</div>
			)}
			<Viewer handle={handle} />
		</>
	);
}

/** The conversation's path reader, the one its answers' path chips are read with. */
function Reader({ where, report }: { readonly where: MentionWhere; readonly report: (reading: Reading) => void }) {
	const Paths = useRegistry(MentionTypes)?.get(FILE_MENTION)?.value.page.pathReader;
	return Paths === undefined ? null : <Paths report={report} where={where} />;
}

function Viewer({ handle }: { readonly handle: ReturnType<typeof ImageViewer.createHandle<ImageViewerItem>> }) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	return (
		<ImageViewer.Root
			handle={handle}
			onOpenChange={(open) => (open ? sheet.open(SHEET) : sheet.close())}
			open={sheet.isOpen(SHEET)}
		>
			<ImageViewer.Popup
				data-inline-images-viewer=""
				label={(index, count) => t("position", index + 1, count)}
				zoom={ZOOM}
			>
				<ImageViewer.Picture />
				<ImageViewer.Count>{(index, count) => t("count", index + 1, count)}</ImageViewer.Count>
				<ImageViewer.Actions aria-label={t("actions")}>
					<Save />
				</ImageViewer.Actions>
				<ImageViewer.Close aria-label={t("close")} />
				<ImageViewer.Previous aria-label={t("previous")} />
				<ImageViewer.Next aria-label={t("next")} />
			</ImageViewer.Popup>
		</ImageViewer.Root>
	);
}

const ZOOM = {};

function Save() {
	const { t } = useMessages(messages);
	const { picture } = ImageViewer.usePicture<ImageViewerItem>();
	const save = () => {
		const link = document.createElement("a");
		link.href = picture.src;
		link.download = picture.filename ?? "";
		link.click();
	};
	return (
		<IconButton aria-label={t("download")} onClick={save}>
			<DownloadIcon />
		</IconButton>
	);
}

/** Whether `element` has come near the screen; once so, it stays. */
export function useNear(element: Element | null): boolean {
	const [near, setNear] = useState(false);
	useEffect(() => {
		if (element === null || near) return;
		const watch = new IntersectionObserver((seen) => seen.some((each) => each.isIntersecting) && setNear(true), {
			root: element.closest("[data-transcript-scroller]"),
			rootMargin: "800px 0px",
		});
		watch.observe(element);
		return () => watch.disconnect();
	}, [element, near]);
	return near;
}
