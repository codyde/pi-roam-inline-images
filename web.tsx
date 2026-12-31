// The plugin on the page: an answer's pictures above its foot, a message's below its bubble.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, ImageIcon } from "@earendil-works/pi-roam/v1/web";
import { mentionType } from "@earendil-works/pi-roam/v1/web/mentions";
import { AnswerFoot, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { FootWithPictures, WhereChip, WhereMention } from "./answer.tsx";
import { AttachedPictures } from "./attached.tsx";
import { messages } from "./messages.ts";
import { inlineImagesPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(AnswerFoot, FootWithPictures, { replaces: true })]);
	mentionType(self, WhereMention, { title: messages.message("place"), icon: ImageIcon, chip: WhereChip });
	composerPart(self, { slot: "controls", part: inlineImagesPlugin.id("attached"), component: AttachedPictures });
	self.contribute(Translations, messages.translations);
});
