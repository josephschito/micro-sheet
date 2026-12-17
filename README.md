# micro-sheet

A lightweight editor for single-line melodies on desktop and mobile. Write on a treble-clef staff and listen as you compose.

## Try the demo

[Open the live demo on GitHub Pages](https://josephschito.github.io/micro-sheet/).

Serve this directory over HTTP and open `index.html`. For example, run `python3 -m http.server 8765` and visit `http://localhost:8765/`.

- **Write** · Choose a duration and tap the staff at the pitch you want. The blue guide shows where the next note will appear.
- **Edit** · Tap a note to select it, drag it to change its pitch, or use the toolbar to change its duration and accidental. Use the eraser to delete it, and the two arrows to undo or redo edits.
- **Listen** · Press ▶ to play the score. You can also hear notes as you add them or drag them to a new pitch.
- **Use the keyboard** · Tab to the staff. Use ↑ and ↓ to choose a pitch, Enter to write it, and ← and → to select an existing note. Delete removes the selected note, and Escape clears the selection.

## Embed the editor

Serve `editor.js` together with `main.js`, `abc.js`, `i18n.js`, `style.css`, and `Bravura.woff2`, keeping their relative paths. Import the editor from a module script in your page.

```html
<div id="score" style="--micro-sheet-height: 28rem"></div>

<script type="module">
  import { createMicroSheet } from './micro-sheet/editor.js';

  const editor = createMicroSheet(document.querySelector('#score'), { language: 'en' });
  editor.importScore(`X:1
T:First melody
M:3/4
L:1/8
K:C
C2 D2 E2 |]`);

  const abc = editor.exportScore();
  // editor.destroy();
</script>
```

Starting with v0.2.0, import and export use ABC notation. See [AGENTS.md](AGENTS.md) for the supported ABC subset and API reference.

Built with plain JavaScript, Web Audio synthesis, and SMuFL music symbols rendered with Bravura. No build step or npm installation is required, and nothing is loaded from other sites.

## License

[MIT](LICENSE). The Bravura font is © Steinberg Media Technologies GmbH, under the [SIL Open Font License](Bravura-LICENSE.txt).
