# Project documentation

The README must be written in English.

## ABC score format

Starting with v0.2.0, `exportScore()` and `importScore(text)` exchange [ABC 2.1 notation](https://abcnotation.com/wiki/abc:standard:v2.1). They use the same method names as v0.1, which used JSON. Keep using the v0.1 release to read older JSON exports.

```abc
X:1
T:Micro-sheet
M:4/4
L:1/8
%%propagate-accidentals octave
K:C
C2 D2 E2 F2 |]
```

Micro-sheet supports one melody in treble clef, pitches from D3 to F5, major or relative minor key signatures, and 4/4 or 3/4 meter. Supported editor durations are sixteenth, eighth, quarter, half, and whole notes and rests, with an optional single dot. ABC ties are read when their combined duration is supported. Exports split notes crossing a barline and link the fragments with ABC ties. Rests across barlines may be divided differently after import, with the same total duration.

Imports read ABC comments, octave marks, ordinary barlines, visible rests, explicit accidentals, and octave- or pitch-wide accidental propagation. An import preserves the sounding pitches and durations, fits events to the editor's regular measure grid, and packs them into consecutive slots. Tune titles, visual gaps between editor slots, and source line breaks are outside the score model. Multiple tunes, chords, repeats, tuplets, voice declarations, and mid-tune key or meter changes are outside the supported subset. The editor supports up to 4096 slots.

## JavaScript API

Import `createMicroSheet` from `editor.js` and call it with an HTML element. It returns an independent editor instance. The optional `language` setting defaults to `en`. Call `destroy()` to remove the editor and release its audio and layout resources.

```js
import { createMicroSheet } from './editor.js';

const microSheet = createMicroSheet(document.querySelector('#score'));
const abc = microSheet.exportScore();
microSheet.importScore(abc);
```

`importScore(text)` validates the tune before replacing the score, including its meter and key signature. The entire import is a single undoable and redoable edit. Invalid or unsupported ABC leaves the current score intact.

```js
microSheet.setKey('Eb');
microSheet.setMeter('3/4');
```

`setKey(name)` accepts a major key name or its relative minor name. A new key signature transposes the existing pitched notes. `getKey()` returns the major key name for the current key signature. `setMeter(value)` accepts `4/4` or `3/4` and recalculates the barlines. Both setters update the corresponding control and record a change for Undo and Redo when the value changes. An invalid input throws a `RangeError` without changing the score.

```js
const microSheet = createMicroSheet(element, { onChange: () => save(microSheet.exportScore()) });
microSheet.importScore(abc);
microSheet.clearHistory();
```

`onChange` is called after each edit made in the editor, Undo and Redo included. Calls to `importScore`, `setKey`, and `setMeter` do not trigger it. `clearHistory()` forgets the edits made so far, so that Undo cannot go back past a score you just loaded.

```js
microSheet.setLanguage('it');
microSheet.getLanguage(); // 'it'
```

The interface starts in English. Supported language codes are `en` (English), `de` (German), `es` (Spanish), `fr` (French), `it` (Italian), `pt` (Portuguese), `sq` (Albanian), and `sv` (Swedish). `setLanguage(code)` updates interface labels, tooltips, and accessible names immediately. Key names follow the language too: “Do maggiore” in Italian, “B-Dur” for B flat major in German. It leaves the score and its history unchanged. Unsupported codes throw a `RangeError`.
