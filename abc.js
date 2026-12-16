const letters = 'CDEFGAB';
const pitches = new Map([['__', -2], ['_', -1], ['=', 0], ['^', 1], ['^^', 2]]);
const accidentalMarks = ['__', '_', '=', '^', '^^'];
const durations = [2, 4, 8, 16, 32];
const legalLengths = new Set(durations.flatMap(ticks => [ticks, ticks * 1.5]));

export function abcDuration(ticks) {
  const duration = durations.indexOf(ticks);
  return duration < 0
    ? { duration: durations.indexOf(ticks / 1.5), dotted: true }
    : { duration, dotted: false };
}

function meterTicks(meter) {
  return Number(meter[0]) * 8;
}

function pitchName(step) {
  const degree = (step % 7 + 7) % 7;
  const octave = 4 + Math.floor(step / 7);
  const letter = letters[degree];
  return octave >= 5
    ? letter.toLowerCase() + "'".repeat(octave - 5)
    : letter + ','.repeat(4 - octave);
}

function lengthText(ticks) {
  if (ticks % 4 === 0) return ticks === 4 ? '' : String(ticks / 4);
  const divisor = ticks % 2 === 0 ? 2 : 1;
  const numerator = ticks / divisor;
  return (numerator === 1 ? '' : String(numerator)) + '/' + 4 / divisor;
}

export function formatABC(entries, meter, key) {
  const barLength = meterTicks(meter);
  const bars = [];
  let bar = [];
  let position = 0;
  for (const { step, ticks, accidental } of entries) {
    const name = step === undefined ? 'z' : pitchName(step);
    let remaining = ticks;
    let mark = accidental === undefined ? '' : accidentalMarks[accidental + 2];
    while (remaining > 0) {
      const fragment = Math.min(remaining, barLength - position);
      remaining -= fragment;
      const tie = remaining > 0 && step !== undefined ? '-' : '';
      bar.push(mark + name + lengthText(fragment) + tie);
      mark = '';
      position += fragment;
      if (position === barLength) {
        bars.push(bar.join(' '));
        bar = [];
        position = 0;
      }
    }
  }
  if (bar.length) bars.push(bar.join(' '));
  const lines = [];
  for (let index = 0; index < bars.length; index += 4) {
    const group = bars.slice(index, index + 4);
    lines.push(group.join(' | ') + (index + 4 >= bars.length ? ' |]' : ' |'));
  }

  return ['X:1', 'T:Micro-sheet', 'M:' + meter, 'L:1/8',
    '%%propagate-accidentals octave', 'K:' + key, ...lines, ''].join('\n');
}

function abcError(message) {
  return new RangeError('ABC: ' + message);
}

function tuneHeader(text) {
  let meter = '4/4';
  let unit;
  let key;
  let propagation = 'pitch';
  let hasReference = false;
  const body = [];
  for (const line of text.split(/\r?\n/)) {
    const directive = /^\s*%%propagate-accidentals\s+(not|octave|pitch)\s*(?:%.*)?$/.exec(line);
    if (directive) {
      if (key) throw abcError('mid-tune accidental settings are not supported.');
      propagation = directive[1];
      continue;
    }
    const clean = line.split('%', 1)[0].trim();
    if (!clean) continue;
    const field = /^([A-Za-z]):\s*(.*)$/.exec(clean);
    if (field) {
      const [, name, value] = field;
      if (name === 'V') throw abcError('voice declarations are not supported.');
      if (name === 'X') {
        if (hasReference || key) throw abcError('only one tune can be imported.');
        hasReference = true;
      }
      if (key) {
        if (name === 'w' || name === 'W') continue;
        throw abcError('mid-tune fields are not supported.');
      }
      if (name === 'M') meter = value === 'C' ? '4/4' : value;
      if (name === 'L') unit = value;
      if (name === 'K') {
        const match = /^([A-Ga-g])([#b]?)(?:\s*(major|maj|minor|min|m))?(?:\s+(?:clef=)?treble)?$/i.exec(value);
        if (!match) throw abcError('use a major or minor key in treble clef.');
        const [, letter, accidental, mode] = match;
        const suffix = mode && ['minor', 'min', 'm'].includes(mode.toLowerCase()) ? 'm' : '';
        key = letter.toUpperCase() + accidental.toLowerCase() + suffix;
      }
      continue;
    }
    if (!key) throw abcError('the K: field must precede the music.');
    body.push(clean);
  }
  if (!key) throw abcError('missing K: key field.');
  if (meter !== '4/4' && meter !== '3/4') throw abcError('only 4/4 and 3/4 are supported.');
  const fraction = /^(\d+)\/(\d+)$/.exec(unit ?? '1/8');
  if (!fraction || Number(fraction[1]) <= 0 || Number(fraction[2]) <= 0) {
    throw abcError('invalid L: unit note length.');
  }
  return { meter, key, propagation, music: body.join(' '), unit: 32 * Number(fraction[1]) / Number(fraction[2]) };
}

function readLength(text, unit) {
  const [, whole, slashes, fraction] = /^(\d*)(\/+)?(\d*)$/.exec(text);
  const numerator = Number(whole || 1);
  const denominator = slashes ? Number(fraction || 2) * 2 ** (slashes.length - 1) : 1;
  const ticks = unit * numerator / denominator;
  if (!Number.isInteger(ticks) || ticks < 1 || ticks > 48) {
    throw abcError('a duration is outside the supported range.');
  }
  return ticks;
}

function normalizeRests(entries) {
  const score = [];
  for (let index = 0; index < entries.length;) {
    if (entries[index].step !== undefined) {
      score.push(entries[index++]);
      continue;
    }

    const start = index;
    while (index < entries.length && entries[index].step === undefined) index++;
    const run = entries.slice(start, index);
    const groupEnds = new Int32Array(run.length + 1).fill(-1);
    groupEnds[run.length] = run.length;
    for (let from = run.length - 1; from >= 0; from--) {
      let ticks = 0;
      for (let to = from; to < run.length; to++) {
        ticks += run[to].ticks;
        if (ticks > 48) break;
        if (legalLengths.has(ticks) && groupEnds[to + 1] !== -1) {
          groupEnds[from] = to + 1;
          break;
        }
      }
    }
    if (groupEnds[0] === -1) throw abcError('the rest durations cannot be represented.');
    for (let from = 0; from < run.length; from = groupEnds[from]) {
      let ticks = 0;
      for (let to = from; to < groupEnds[from]; to++) ticks += run[to].ticks;
      score.push({ ticks });
    }
  }
  return score;
}

export function parseABC(text, { supportsKey, keyOffset, minStep, maxStep, maxNotes }) {
  if (typeof text !== 'string') throw new TypeError('The score must be an ABC string.');
  const { meter, key, propagation, music, unit } = tuneHeader(text);
  if (!supportsKey(key)) throw abcError('unsupported key ' + key + '.');

  const token = /\s+|\[\||\|\]|\|\||\||(__|_|=|\^\^|\^)?([A-Ga-gz])([,']*)(\d*(?:\/+\d*)?)(-)?/y;
  const entries = [];
  const sourceAccidentals = new Map();
  let tied;
  while (token.lastIndex < music.length) {
    const from = token.lastIndex;
    const match = token.exec(music);
    if (!match) throw abcError('unsupported notation near ' + music.slice(from, from + 12) + '.');
    const [value, mark, name, octaveMarks, length, tie] = match;
    if (!name) {
      if (value.includes('|')) sourceAccidentals.clear();
      continue;
    }

    const ticks = readLength(length, unit);
    let entry;
    if (name === 'z') {
      if (mark || octaveMarks || tie || tied) throw abcError('invalid rest or tie.');
      entry = { ticks };
    } else {
      const degree = letters.indexOf(name.toUpperCase());
      if (octaveMarks.includes(',') && octaveMarks.includes("'")) throw abcError('invalid octave.');
      const octave = (name === name.toLowerCase() ? 1 : 0) +
        (octaveMarks.startsWith(',') ? -octaveMarks.length : octaveMarks.length);
      const step = degree + 7 * octave;
      if (step < minStep || step > maxStep) throw abcError('a pitch is outside the staff range.');
      const accidentalKey = propagation === 'pitch' ? degree : step;
      const explicit = pitches.get(mark);
      if (explicit !== undefined && propagation !== 'not') sourceAccidentals.set(accidentalKey, explicit);
      const offset = explicit ?? tied?.offset ?? sourceAccidentals.get(accidentalKey) ?? keyOffset(step, key);
      if (tied) {
        if (tied.step !== step || tied.offset !== offset) throw abcError('a tie must join notes of the same pitch.');
        tied.ticks += ticks;
        if (tied.ticks > 48) throw abcError('a tied note is longer than micro-sheet supports.');
        entry = tied;
      } else {
        entry = { step, ticks, offset, explicit };
      }
    }
    if (!tied) entries.push(entry);
    tied = tie ? entry : undefined;
    if (entries.length > maxNotes * 3) throw abcError('the score is too long.');
  }
  if (tied) throw abcError('an unfinished tie remains.');

  const score = normalizeRests(entries);
  if (score.length > maxNotes) throw abcError('the score is too long.');
  const editorAccidentals = new Map();
  const barLength = meterTicks(meter);
  let position = 0;
  let bar = -1;
  const notes = score.map(({ step, ticks, offset, explicit }) => {
    if (!legalLengths.has(ticks)) throw abcError('a note duration cannot be represented.');
    const currentBar = Math.floor(position / barLength);
    if (bar !== currentBar) {
      editorAccidentals.clear();
      bar = currentBar;
    }
    position += ticks;
    if (step === undefined) return { ticks };
    const inherited = editorAccidentals.get(step) ?? keyOffset(step, key);
    const accidental = explicit !== undefined || offset !== inherited ? offset : undefined;
    if (accidental !== undefined) editorAccidentals.set(step, accidental);
    return { step, ticks, accidental };
  });
  return { key, meter, notes };
}
