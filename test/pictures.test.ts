// Which pictures an answer, a turn and a message have: pure rules, no page.
import assert from "node:assert/strict";
import { it } from "node:test";
import { type Entry, messagePictures, picturesNamed, turnPictures } from "../pictures.ts";

const named = (markdown: string) => picturesNamed(markdown).map((source) => source.key);

it("reads an answer's picture files from code, links, pictures and full paths, each once", () => {
	assert.deepEqual(
		named(
			"See `shots/a.png`, ![b](./b%20c.jpg), [d](</x/d e.webp>) and /tmp/out/f.gif, then `shots/a.png` again. " +
				"`/Users/me/Application Support/g.PNG:3` file `file:///tmp/h%20i.svg`",
		),
		[
			"shots/a.png",
			"./b c.jpg",
			"/x/d e.webp",
			"/tmp/out/f.gif",
			"/Users/me/Application Support/g.PNG",
			"/tmp/h i.svg",
		],
	);
});

it("takes no web address, glob, command, other file or fenced code for a picture", () => {
	assert.deepEqual(
		named(
			"![x](https://a.b/c.png) https://a.b/d.png `*.png` `.png` `open a.png` `src/app.ts`\n\n```sh\ncat `/tmp/e.png` /tmp/f.png\n```\n",
		),
		[],
	);
});

const ref = { kind: "entry", entry: 4, message: 0, part: 0 };
const user = (id: number): Entry & { id: number } => ({
	id,
	kind: "pi.harness.input",
	model: [{ role: "user", content: [] }],
});
const assistant = (...content: unknown[]): Entry => ({ kind: "pi.assistant", model: [{ role: "assistant", content }] });
const result = (message: object): Entry => ({ kind: "pi.tool-result", model: [{ role: "toolResult", ...message }] });
const image = { type: "image", mimeType: "image/png", ref, width: 1, height: 1 };

it("shows a turn's pictures only: read, made in a script, named on the way", () => {
	const entries = [
		assistant({ type: "text", text: "Done." }),
		result({
			toolCallId: "2",
			toolName: "codemode",
			content: [],
			details: {
				calls: [
					{ name: "read", args: '{"path":"in-script.png"}', status: "ok" },
					{ name: "read", args: '{"path":"gone.png"}', status: "error" },
					{ name: "gen", args: "{}", status: "ok", subject: { images: [{ path: "/up/made.png" }] } },
				],
			},
		}),
		result({ toolCallId: "1", toolName: "read", content: [image] }),
		assistant(
			{ type: "text", text: "Look: `note.png`" },
			{ type: "toolCall", id: "1", arguments: { path: "/tmp/r.png" } },
		),
		user(2),
		result({ toolCallId: "0", toolName: "read", content: [image] }),
	];
	assert.deepEqual(
		turnPictures(entries).map(({ kind, name }) => [kind, name]),
		[
			["path", "note.png"],
			["entry", "r.png"],
			["path", "in-script.png"],
			["path", "made.png"],
		],
	);
});

it("shows a message's picture files", () => {
	const mention = (path: string) => ({
		type: "pi.files.file",
		subject: { machine: "m", path },
		label: path,
		at: 0,
		end: 1,
		blocks: 0,
	});
	const entry = {
		kind: "pi.harness.input",
		data: { author: {}, mentions: [mention("/u/a.png"), mention("/u/b.ts")] },
	};
	assert.deepEqual(
		messagePictures(entry).map((source) => source.key),
		["m:/u/a.png"],
	);
});
