# Project documentation

The README must be written in English.

# micro-sheet score format, version 1

A score is a JSON document. Version 1 describes a monophonic staff in treble clef. Each slot can contain one note or one rest.

```json
{
  "format": "micro-sheet",
  "version": 1,
  "key": "C",
  "meter": "4/4",
  "notes": [
    { "slot": 0, "duration": "1/4", "pitch": "C4" },
    { "slot": 1, "duration": "1/4", "pitch": "D4" },
    { "slot": 2, "duration": "1/4", "pitch": "E4" }
  ]
}
```

- **Key signature.** `key` uses the major key name, such as `Eb`. Import also accepts the relative minor name, such as `Cm`. Export always uses the major key name. Import preserves the pitches written in the document.
- **Meter.** Supported values are `4/4` (default) and `3/4`.
- **Position.** `slot` is an integer from 0 to 4095 that determines the order on the staff. Empty slots create visual space. Use a rest for silence during playback.
- **Duration.** Supported values are `1/16`, `1/8`, `1/4`, `1/2`, and `1`. Set the optional `dotted` field to `true` to increase the duration by half.
- **Note.** `pitch` is a letter from A to G followed by the octave number. `C4` is middle C. The supported range extends from `D3` to `F5`, corresponding to four ledger lines above and below the staff. The optional `accidental` field accepts `bb`, `b`, `n`, `#`, or `##`. When omitted, the note inherits an accidental on the same pitch earlier in its measure, or follows the key signature if there is none.
- **Rest.** Set `"rest": true` and omit `pitch` and `accidental`.

## JavaScript API

Import `createMicroSheet` from `editor.js` and call it with an HTML element. It returns an independent editor instance. The optional `language` setting defaults to `en`. Call `destroy()` to remove the editor and release its audio and layout resources.

```js
import { createMicroSheet } from './editor.js';

const microSheet = createMicroSheet(document.querySelector('#score'));
const text = microSheet.exportScore();
microSheet.importScore(text);
```

`exportScore()` returns a JSON string ordered by slot. `importScore(text)` validates the document before replacing the score, including its meter and key signature. The entire import is a single undoable and redoable edit. Malformed JSON, an unsupported version, or an invalid value throws an exception and leaves the current score intact.

```js
microSheet.setKey('Eb');
microSheet.setMeter('6/8');
```

`setKey(name)` accepts a major key name or its relative minor name. A new key signature transposes the existing pitched notes. `getKey()` returns the major key name for the current key signature. `setMeter(value)` accepts a supported meter string and recalculates the barlines. Both setters update the corresponding control and record a change for Undo and Redo when the value changes. An invalid input throws a `RangeError` without changing the score.

```js
microSheet.setLanguage('it');
microSheet.getLanguage(); // 'it'
```

The interface starts in English. Supported language codes are `en` (English), `de` (German), `es` (Spanish), `fr` (French), `it` (Italian), `pt` (Portuguese), `sq` (Albanian), and `sv` (Swedish). `setLanguage(code)` updates interface labels, tooltips, and accessible names immediately. It leaves the score and its history unchanged. Unsupported codes throw a `RangeError`.
