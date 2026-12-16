# micro-sheet

A lightweight editor for single-line melodies on desktop and mobile. Write on a treble-clef staff and listen as you compose.

## Get started

Open [index.html](index.html) in your browser. On mobile, open the same page from a static server your phone can reach.

- **Write** · Choose a duration and tap the staff at the pitch you want. The blue guide shows where the next note will appear.
- **Edit** · Tap a note to select it, drag it to change its pitch, or use the toolbar to change its duration or accidental. Use the eraser to delete it, and the two arrows to undo or redo edits.
- **Listen** · Press ▶ to play the score. You can also hear notes as you add them or drag them to a new pitch.
- **Set the key and meter** · Choose a key signature and either 4/4 or 3/4. The staff wraps to fit the available width.

## Use the API

```js
microSheet.setLanguage('en');
microSheet.setKey('C');
microSheet.setMeter('3/4');

const text = microSheet.exportScore();
microSheet.importScore(text);
```

See [AGENTS.md](AGENTS.md) for the JSON score format and complete API reference.

Built with plain JavaScript, Web Audio synthesis, and SMuFL music symbols rendered with Bravura.
