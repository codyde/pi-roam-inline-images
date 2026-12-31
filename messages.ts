// The plugin's texts people read: a picture's name aloud, and the full-screen viewer's controls.

import { inlineImagesPlugin } from "./plugin.ts";

export const messages = inlineImagesPlugin.messages({
	en: {
		place: "Conversation",
		show: (name: string) => `Show ${name} full screen`,
		position: (index: number, count: number) => `Image ${index} of ${count}`,
		count: (index: number, count: number) => `${index} of ${count}`,
		more: (count: number) => `Show ${count} more`,
		actions: "Image actions",
		download: "Download",
		close: "Close",
		previous: "Previous image",
		next: "Next image",
	},
	de: {
		place: "Unterhaltung",
		show: (name: string) => `${name} im Vollbild zeigen`,
		position: (index: number, count: number) => `Bild ${index} von ${count}`,
		count: (index: number, count: number) => `${index} von ${count}`,
		more: (count: number) => `${count} weitere zeigen`,
		actions: "Bildaktionen",
		download: "Herunterladen",
		close: "Schließen",
		previous: "Vorheriges Bild",
		next: "Nächstes Bild",
	},
});
