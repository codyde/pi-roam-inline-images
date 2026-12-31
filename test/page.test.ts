// Pictures in the whole page: Chrome on a real server with this device's files and a session's worker, a scripted
// model. The full page, as the pictures cross all of them: an answer's named file, a picture the agent only read, one
// pasted into the composer, and the full-screen viewer that Back closes.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelId } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	openPage,
	owner,
	SHOTS,
	TEST_MODEL_PROVIDER,
	targetPath,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

// The plugin's own files alone, in a folder of their own: beside its `node_modules`, the server's build would take the
// installed Pi Roam's contracts for files outside the plugin.
const SOURCE = fileURLToPath(new URL("../", import.meta.url));
const ROOT = realpathSync(mkdtempSync(join(tmpdir(), "inline-images-")));
after(() => rmSync(ROOT, { recursive: true, force: true }));
for (const name of readdirSync(SOURCE))
	if (/\.(ts|tsx|css|json)$/.test(name)) cpSync(join(SOURCE, name), join(ROOT, name));

const FIELD = "[data-message]";
const ANSWERS = `[...document.querySelectorAll("[data-transcript-answer] [data-inline-images]")]`;
const SENT = `[...document.querySelectorAll("[data-inline-images-message] [data-inline-images] img")]`;
const sizes = (within: string) =>
	`JSON.stringify(${within}.map((g) => [...g.querySelectorAll("img")].map((i) => [i.alt, i.naturalWidth, i.naturalHeight])))`;

/** A plain picture as PNG. */
function png(width: number, height: number, rgb: readonly number[]): Buffer {
	const chunk = (type: string, data: Buffer) => {
		const body = Buffer.concat([Buffer.from(type), data]);
		const length = Buffer.alloc(4);
		length.writeUInt32BE(data.length);
		const sum = Buffer.alloc(4);
		sum.writeUInt32BE(crc32(body));
		return Buffer.concat([length, body, sum]);
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0);
	head.writeUInt32BE(height, 4);
	head.set([8, 2], 8);
	const line = Buffer.from([0, ...Array.from({ length: width }, () => rgb).flat()]);
	const pixels = Buffer.concat(Array.from({ length: height }, () => line));
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", head),
		chunk("IDAT", deflateSync(pixels)),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

it("shows named, read and attached pictures in the chat", { skip: BROWSER_SKIP }, async () => {
	const folder = await mkdtemp(join(tmpdir(), "inline images-"));
	const one = join(folder, "chart one.png");
	const two = join(folder, "two.png");
	await writeFile(one, png(600, 300, [40, 110, 220]));
	await writeFile(two, png(200, 400, [230, 120, 40]));
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	const { browser, server } = page;
	try {
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const script = [
			`Both charts: \`${one}\` and \`${two}\`. Not there: \`${join(folder, "gone.png")}\``,
			callAnswer("read", { path: two }),
			"I looked at it.",
			"Nothing to see.",
			"Thanks for the picture.",
		];
		const provider = await testModelProvider(server, { workspace: pi, by: page.as, script }, context);
		const session = await server.host.root(async (ctx) => {
			const input = { model: { provider, model: "faux-1" as ModelId, thinking: "off" as const }, location: null };
			const by = { kind: "person" as const, person: page.as.person };
			const make = { workspace: pi, name: "Charts", input, by };
			return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, make, ctx)).workspace as WorkspaceId;
		}, context);
		await page.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
		await browser.wait(`document.querySelector("${FIELD}") !== null`);

		await browser.type(FIELD, "Draw the charts");
		await browser.enter();
		await browser.wait(`${ANSWERS}[0]?.dataset.inlineImages === "2"`);
		assert.deepEqual(JSON.parse(await browser.evaluate<string>(sizes(ANSWERS))), [
			[
				["chart one.png", 600, 300],
				["two.png", 200, 400],
			],
		]);
		await browser.screenshot(join(SHOTS, "inline-answer.png"));

		await browser.click(`[data-inline-images] button`);
		await browser.wait(`document.querySelector("[data-inline-images-viewer]") !== null`);
		await browser.screenshot(join(SHOTS, "inline-viewer.png"));
		await browser.evaluate("history.back()");
		await browser.wait(`document.querySelector("[data-inline-images-viewer]") === null`);

		await browser.type(FIELD, "Look at the second");
		await browser.enter();
		await browser.wait(`${ANSWERS}.length === 2`);
		assert.deepEqual(JSON.parse(await browser.evaluate<string>(sizes(ANSWERS)))[1], [["two.png", 200, 400]]);

		await browser.type(FIELD, "And?");
		await browser.enter();
		await browser.wait(`document.body.innerText.includes("Nothing to see.")`);

		const bytes = png(320, 240, [60, 170, 90]).toString("base64");
		await browser.evaluate(`(() => {
			const data = new DataTransfer();
			data.items.add(new File([Uint8Array.from(atob("${bytes}"), (c) => c.charCodeAt(0))], "pasted.png", { type: "image/png" }));
			const field = document.querySelector("${FIELD}");
			field.focus();
			field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
		})()`);
		await browser.wait(`document.querySelector("${FIELD}").innerText.includes("pasted.png")`);
		await browser.enter();
		await browser.wait(`${SENT}.length === 1 && document.body.innerText.includes("Thanks for the picture.")`);
		assert.equal(await browser.evaluate<number>(`${SENT}[0].naturalWidth`), 320);
		// A turn without pictures shows none, nor another turn's.
		assert.equal(await browser.evaluate<number>(`${ANSWERS}.length`), 2);
		await browser.screenshot(join(SHOTS, "inline-attached.png"));

		// After a reload, all of them again.
		await browser.evaluate("location.reload()");
		await browser.wait(`${SENT}.length === 1`);
		await browser.wait(`${ANSWERS}.length === 2`);
		assert.deepEqual([server.errors, server.pageErrors], [[], []]);
	} finally {
		if (server.errors.length + server.pageErrors.length > 0) console.error(server.errors, server.pageErrors);
		await browser.screenshot(join(SHOTS, "inline-last.png"));
		await page.close(context);
		await rm(folder, { recursive: true, force: true });
	}
});
