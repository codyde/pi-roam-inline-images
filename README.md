# Inline images

See images right in the Pi Roam chat, instead of opening each one from its file name.

![Two charts shown under an agent's answer](docs/inline-images.png)

## Install

On Pi's Plugins page, choose **Add plugin** and enter:

```text
git:github.com/codyde/pi-roam-inline-images@release
```

It needs Pi Roam 1.12 or newer, and npm on the computer Pi runs on (it comes with [Node.js](https://nodejs.org)).

That works in the Pi Roam Mac app as it is, without npm. It is also on npm, as `npm:@codyde/pi-roam-inline-images`, for a
Pi that runs on a Node with npm. The Mac app refuses every `npm:` address, as the Node it brings along has none.

## What shows

- **Under an answer:** the image files it mentions. If it mentions none, the images the agent read, generated or got from
  a tool in that turn.
- **Under your messages:** the images you attached, pasted or named with `@`.

Click an image to see it full screen, with zoom and Download. PNG, JPEG, GIF, WebP, AVIF, BMP and SVG files show, up to
40 MB each.

## Limits

- An answer's images show once it is finished, not while the agent works.
- Images on the web stay links. Loading one by itself would tell its server that you read the answer, and its address can
  carry data out.
- Files are read as you, with your own access to the machine. One that has moved or that you may not read shows nothing.
- Pi Roam has no place for plugins under a person's message, so that part relies on the transcript's markup
  (`attached.tsx`) and a Pi Roam update could break it. Images under answers use a supported extension point.
- It replaces the row under an answer (`AnswerFoot`), so it doesn't combine with another plugin that does the same.

## Develop

Needs Node 26.15.1 or newer, and Chrome or Chromium for the page test.

```sh
npm install --ignore-scripts
npm run check
npm test
npm run test:page
```

To run your copy, install the folder instead (`pi-roam plugin install ~/code/pi-roam-inline-images`) and press **Apply**
on the Plugins page after each edit.

## License

MIT
