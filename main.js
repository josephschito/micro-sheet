import { translations } from './i18n.js';

export function mountEditor(root, initialLanguage, fontReady) {
  const document = root.ownerDocument;
  let destroyed = false;
  const glyph = String.fromCodePoint;
  const durationValues = ['1/16', '1/8', '1/4', '1/2', '1'];
  const maxScoreSlots = 4096;
  const durations = [
    ['sixteenth', 0xE1D9, 0xE4E7],
    ['eighth', 0xE1D7, 0xE4E6],
    ['quarter', 0xE1D5, 0xE4E5],
    ['half', 0xE1D3, 0xE4E4],
    ['whole', 0xE1D2, 0xE4E3],
  ];

  const symbols = [
    ['doubleFlat', 0xE264], ['flat', 0xE260], ['natural', 0xE261],
    ['sharp', 0xE262], ['doubleSharp', 0xE263],
  ];
  const majorKeys = 'Cb Gb Db Ab Eb Bb F C G D A E B F# C#'.split(' ');
  const minorKeys = 'Ab Eb Bb F C G D A E B F# C# G# D# A#'.split(' ');
  const keys = new Map(majorKeys.map((name, index) => [name, index - 7]));
  minorKeys.forEach((name, index) => keys.set(name + 'm', index - 7));

  const byId = id => root.getElementById(id);
  const staff = byId('staff');
  const scoreArea = staff.parentElement;
  const systems = byId('systems');
  const notes = byId('notes');
  const playbackButton = byId('playback');
  const scoreNotes = new Map();
  const undoButton = byId('undo');
  const redoButton = byId('redo');
  const undoHistory = [];
  const redoHistory = [];
  const pencil = byId('pencil');
  const eraser = byId('eraser');
  const preview = byId('preview');
  const nextNoteGuide = byId('next-note');
  const barlines = byId('barlines');
  const meter = byId('meter');
  const supportedMeters = new Set(Array.from(meter.options, option => option.value));
  const key = byId('key');
  const svgNamespace = 'http://www.w3.org/2000/svg';
  const systemHeight = 160;
  const desktopStaffScale = 1120 / 760;
  const compactStaffScale = 1.22;
  let staffWidth = 760;
  const clefX = 20;
  const clefGlyph = glyph(0xE050);
  const glyphCanvas = document.createElement('canvas');
  glyphCanvas.width = 1;
  glyphCanvas.height = 1;
  const glyphContext = glyphCanvas.getContext('2d');
  if (glyphContext) glyphContext.font = '40px Bravura';
  let firstNoteX = 80;
  let slotsPerSystem = 1;
  let systemCount = 1;
  let nextScoreSlot = 0;
  let layoutKey;
  let layoutMeter;
  const standardNoteSpacing = 36;
  let noteSpacing = standardNoteSpacing;
  const topStaffY = 60;
  const staffSpace = 10;
  const noteStep = staffSpace / 2;
  const middleStaffY = 80;
  const bottomStaffY = 100;
  const ledgerCount = 4;
  const highestY = topStaffY - ledgerCount * staffSpace;
  const lowestY = bottomStaffY + ledgerCount * staffSpace;

  function musicText(parent, x, y, value) {
    const text = document.createElementNS(svgNamespace, 'text');
    text.setAttribute('x', x);
    text.setAttribute('y', y);
    text.textContent = value;
    parent.append(text);
    return text;
  }

  function glyphBounds(text, fallbackWidth) {
    const metrics = glyphContext?.measureText(text);
    return {
      left: -(metrics?.actualBoundingBoxLeft ?? 0),
      right: metrics?.actualBoundingBoxRight ?? fallbackWidth,
    };
  }

  function noteGlyph(duration, rest) {
    if (rest) return durations[duration][2];
    return duration === 4 ? 0xE0A2 : duration === 3 ? 0xE0A3 : 0xE0A4;
  }

  function signatureLayout() {
    const fifths = keys.get(key.value);
    const count = Math.abs(fifths);
    const accidentalX = 52;
    const accidentalGlyph = glyph(fifths > 0 ? 0xE262 : 0xE260);
    const [numerator, denominator] = meter.value.split('/');
    const digits = value => Array.from(value, digit => glyph(0xE080 + Number(digit))).join('');
    const top = digits(numerator);
    const bottom = digits(denominator);
    const meterX = 56 + count * 10;
    const topBounds = glyphBounds(top, 16);
    const bottomBounds = glyphBounds(bottom, 16);
    const meterLeft = meterX + Math.min(topBounds.left, bottomBounds.left);
    const meterRight = meterX + Math.max(topBounds.right, bottomBounds.right);
    const precedingRight = count
      ? accidentalX + (count - 1) * 10 + glyphBounds(accidentalGlyph, 10).right
      : clefX + glyphBounds(clefGlyph, 27).right;
    const gap = Math.max(0, meterLeft - precedingRight);

    const first = scoreNotes.get(0);
    const head = glyphBounds(glyph(noteGlyph(first?.duration ?? 2, first?.rest)), 12);
    let noteLeft = (head.right - head.left) / 2;
    if (first?.accidental !== undefined && !first.rest) {
      const mark = glyphBounds(glyph(first.accidental), 10);
      noteLeft += 3 + mark.right - mark.left;
    }
    return { fifths, count, accidentalX, accidentalGlyph, top, bottom, meterX, start: meterRight + gap + noteLeft };
  }

  function drawSignature(signature, layout, showMeter) {
    const { fifths, count, accidentalX, accidentalGlyph, top, bottom, meterX } = layout;
    const positions = fifths > 0 ? [60, 75, 55, 70, 85, 65, 80] : [80, 65, 85, 70, 90, 75, 95];
    for (let index = 0; index < count; index++) {
      musicText(signature, accidentalX + index * 10, positions[index], accidentalGlyph);
    }
    if (showMeter) {
      musicText(signature, meterX, 70, top);
      musicText(signature, meterX, 90, bottom);
    }
  }

  function displayPitch(name) {
    return name.replace('#', '♯').replace('b', '♭');
  }

  for (const major of majorKeys) {
    const option = document.createElement('option');
    option.value = major;
    key.add(option);
  }

  let language = 'en';
  let messages = translations.en;

  function setLanguage(code) {
    if (typeof code !== 'string' || !Object.hasOwn(translations, code)) throw new RangeError('Unsupported language: ' + code);
    language = code;
    messages = translations[code];
    root.host.lang = code;

    for (const element of root.querySelectorAll('[data-i18n-aria]')) {
      const label = messages[element.dataset.i18nAria];
      element.setAttribute('aria-label', label);
      if (element.tagName === 'BUTTON') element.title = label;
    }

    for (const [index, option] of Array.from(key.options).entries()) {
      const separator = code === 'de' || code === 'sv' ? '-' : ' ';
      const major = displayPitch(majorKeys[index]) + separator + messages.major;
      const minor = displayPitch(minorKeys[index]) + separator + messages.minor;
      option.textContent = major + ' / ' + minor;
    }

    showPlayback(Boolean(activePlayback));
  }

  function tool(group, label, character, activate) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.i18nAria = label;
    button.title = messages[label];
    button.setAttribute('aria-label', messages[label]);
    button.setAttribute('aria-pressed', 'false');
    const icon = document.createElementNS(svgNamespace, 'svg');
    icon.setAttribute('viewBox', '0 0 32 48');
    icon.setAttribute('aria-hidden', 'true');
    const hasStem = character === 0xE1E7 || (character >= 0xE1D3 && character <= 0xE1D9);
    const baseline = hasStem ? 36 : 24;
    if (character === 0xE1E7) {
      musicText(icon, 8, baseline, glyph(0xE1D5));
      musicText(icon, 20, baseline, glyph(character));
    } else {
      const symbol = musicText(icon, 16, baseline, glyph(character));
      symbol.setAttribute('text-anchor', 'middle');
    }
    button.append(icon);
    button.addEventListener('click', () => activate(button));
    group.append(button);
    return button;
  }

  let duration = 2;
  let accidental;
  let dotted = false;
  let rest = false;

  let editTool = 'drawing';
  let previewPosition;
  let draft;
  let replacedGroup;
  let selectedSlot;
  let selectedGroup;

  function clearPreview() {
    if (!previewPosition) return;
    previewPosition = undefined;
    preview.replaceChildren();
  }

  function cancelDraft() {
    if (!draft) return;
    const { pointerId } = draft;
    draft = undefined;
    replacedGroup?.removeAttribute('visibility');
    replacedGroup = undefined;
    staff.classList.remove('placing-note');
    if (staff.hasPointerCapture(pointerId)) staff.releasePointerCapture(pointerId);
    clearPreview();
  }

  function selectTool(tool) {
    cancelDraft();
    editTool = tool;
    pencil.setAttribute('aria-pressed', tool === 'drawing');
    eraser.setAttribute('aria-pressed', tool === 'erasing');
    staff.classList.toggle('drawing', tool === 'drawing');
    staff.classList.toggle('erasing', tool === 'erasing');
    selectNote();
    clearPreview();
  }

  pencil.addEventListener('click', () => selectTool('drawing'));
  eraser.addEventListener('click', () => selectTool('erasing'));

  function selectNote(slot) {
    selectedGroup?.classList.remove('selected-note');
    const note = scoreNotes.get(slot);
    selectedSlot = note?.slot;
    selectedGroup = note?.group;
    selectedGroup?.classList.add('selected-note');
    syncNoteTools();
  }

  function syncNoteTools() {
    const note = scoreNotes.get(selectedSlot);
    durationButtons.forEach((button, index) => {
      button.setAttribute('aria-pressed', (note?.duration ?? duration) === index);
    });
    dotButton.setAttribute('aria-pressed', note?.dotted ?? dotted);
    restButton.setAttribute('aria-pressed', note?.rest ?? rest);
    accidentalButtons.forEach(([character, button]) => {
      button.disabled = note?.rest === true;
      button.setAttribute('aria-pressed', !note?.rest && (note ? note.accidental : accidental) === character);
    });
  }

  function updateSelected(note, changes) {
    const group = document.createElementNS(svgNamespace, 'g');
    const updated = { ...note, ...changes, group };
    setScoreNote(note.slot, updated);
    drawNote(group, updated);
    recordChange(() => setScoreNote(note.slot, note), () => setScoreNote(note.slot, updated));
    void auditionNote(updated);
  }

  const durationButtons = durations.map(([label, character], index) =>
    tool(byId('durations'), label, character, () => {
      const note = scoreNotes.get(selectedSlot);
      if (note) {
        if (note.duration !== index) updateSelected(note, { duration: index });
      } else {
        duration = index;
        syncNoteTools();
      }
    })
  );

  const dotButton = tool(byId('modifiers'), 'dot', 0xE1E7, () => {
    const note = scoreNotes.get(selectedSlot);
    if (note) updateSelected(note, { dotted: !note.dotted });
    else {
      dotted = !dotted;
      syncNoteTools();
    }
  });

  const restButton = tool(byId('modifiers'), 'rest', 0xE4E5, () => {
    const note = scoreNotes.get(selectedSlot);
    if (note) {
      if (note.rest) updateSelected(note, { rest: false, y: note.pitchBeforeRest ?? middleStaffY });
      else updateSelected(note, { rest: true, y: middleStaffY, pitchBeforeRest: note.y });
    } else {
      rest = !rest;
      syncNoteTools();
    }
  });

  const accidentalButtons = symbols.map(([label, character]) => [
    character,
    tool(byId('accidentals'), label, character, () => {
      const note = scoreNotes.get(selectedSlot);
      if (note) {
        if (!note.rest) updateSelected(note, { accidental: note.accidental === character ? undefined : character });
      } else {
        accidental = accidental === character ? undefined : character;
        syncNoteTools();
      }
    }),
  ]);
  syncNoteTools();

  function orderedScore() {
    return [...scoreNotes.values()].sort((a, b) => a.slot - b.slot);
  }

  function quarterBeats(note) {
    return 2 ** (note.duration - 2) * (note.dotted ? 1.5 : 1);
  }

  function beatsPerMeasure() {
    const [numerator, denominator] = meter.value.split('/').map(Number);
    return numerator * 4 / denominator;
  }

  function scoreTimeline(entries, fifths) {
    const measureLength = beatsPerMeasure();
    const measureAccidentals = new Map();
    let elapsed = 0;
    let measure = -1;
    return entries.map(note => {
      const nextMeasure = Math.floor(elapsed / measureLength);
      if (measure !== nextMeasure) {
        measureAccidentals.clear();
        measure = nextMeasure;
      }

      let offset;
      if (!note.rest) {
        const step = pitchStep(note.y);
        if (note.accidental !== undefined) measureAccidentals.set(step, alteration[note.accidental]);
        offset = measureAccidentals.get(step) ?? keyAlteration(step, fifths);
      }

      const length = quarterBeats(note);
      const entry = { note, start: elapsed, length, measure, offset };
      elapsed += length;
      return entry;
    });
  }

  function noteX(slot) {
    return firstNoteX + (slot % slotsPerSystem) * noteSpacing;
  }

  function systemY(slot) {
    return Math.floor(slot / slotsPerSystem) * systemHeight;
  }

  function placeNote(group, slot) {
    group.setAttribute('transform', `translate(${noteX(slot)} ${systemY(slot)})`);
  }

  function focusStaffRow(slot) {
    scoreArea.focus({ preventScroll: true });
    const row = systems.children[Math.floor(slot / slotsPerSystem)];
    const { top, bottom, height } = row.getBoundingClientRect();
    const viewport = scoreArea.getBoundingClientRect();
    if (top < viewport.top || height > scoreArea.clientHeight) {
      scoreArea.scrollTop += top - viewport.top;
    } else if (bottom > viewport.bottom) {
      scoreArea.scrollTop += bottom - viewport.bottom;
    }
  }

  function layoutScore() {
    if (destroyed) return;
    const containerWidth = staff.clientWidth;
    const compact = containerWidth > 0 && containerWidth <= 600;
    const scale = compact ? compactStaffScale : desktopStaffScale;
    const width = containerWidth / scale || staffWidth;
    const signature = signatureLayout();
    const { start } = signature;
    const available = width - 24 - start;
    const spacing = compact
      ? Math.max(18, Math.min(standardNoteSpacing, available / 7))
      : standardNoteSpacing;
    const capacity = Math.max(1, 1 + Math.floor((available + 0.001) / spacing));
    let lastSlot = -1;
    for (const slot of scoreNotes.keys()) lastSlot = Math.max(lastSlot, slot);
    nextScoreSlot = lastSlot + 1;
    const rows = Math.floor(Math.min(nextScoreSlot, maxScoreSlots - 1) / capacity) + 1;
    const positionChanged = start !== firstNoteX || capacity !== slotsPerSystem || spacing !== noteSpacing;
    const geometryChanged = width !== staffWidth || rows !== systemCount;
    if (positionChanged || geometryChanged || layoutKey !== key.value || layoutMeter !== meter.value) {
      staffWidth = width;
      firstNoteX = start;
      noteSpacing = spacing;
      slotsPerSystem = capacity;
      systemCount = rows;
      layoutKey = key.value;
      layoutMeter = meter.value;
      cancelDraft();
      clearPreview();
      staff.setAttribute('viewBox', `0 0 ${width} ${rows * systemHeight}`);
      systems.replaceChildren();
      for (let row = 0; row < rows; row++) {
        const system = document.createElementNS(svgNamespace, 'g');
        system.setAttribute('transform', `translate(0 ${row * systemHeight})`);
        const lines = document.createElementNS(svgNamespace, 'path');
        let path = '';
        for (let y = topStaffY; y <= bottomStaffY; y += staffSpace) path += `M12 ${y}H${width - 12}`;
        lines.setAttribute('d', path);
        lines.setAttribute('fill', 'none');
        lines.setAttribute('stroke', 'currentColor');
        const surface = document.createElementNS(svgNamespace, 'rect');
        const surfaceLeft = firstNoteX - 10;
        const surfaceRight = width - 8;
        surface.setAttribute('class', 'edit-surface');
        surface.setAttribute('x', surfaceLeft);
        surface.setAttribute('y', highestY - noteStep / 2);
        surface.setAttribute('width', surfaceRight - surfaceLeft);
        surface.setAttribute('height', lowestY - highestY + noteStep);
        surface.setAttribute('fill', 'transparent');
        system.append(surface, lines);
        musicText(system, clefX, 90, clefGlyph);
        drawSignature(system, signature, row === 0);
        systems.append(system);
      }
      if (positionChanged) {
        for (const note of scoreNotes.values()) placeNote(note.group, note.slot);
      }
    }
    nextNoteGuide.setAttribute('display', nextScoreSlot < maxScoreSlots ? 'inline' : 'none');
    if (nextScoreSlot < maxScoreSlots) placeNote(nextNoteGuide, nextScoreSlot);
    drawBarlines();
  }

  function drawBarlines() {
    const measureLength = beatsPerMeasure();
    const entries = orderedScore();
    let elapsed = 0;
    let boundary = measureLength;
    let path = '';
    for (const [index, note] of entries.entries()) {
      const length = quarterBeats(note);
      const x = noteX(note.slot);
      const y = systemY(note.slot);
      const next = entries[index + 1];
      const endX = next && systemY(next.slot) === y ? noteX(next.slot) : Math.min(staffWidth - 12, x + noteSpacing);
      while (boundary <= elapsed + length) {
        const fraction = (boundary - elapsed) / length;
        const gap = endX - x;
        const margin = Math.min(12, gap / 3);
        const lineX = x + margin + (gap - 2 * margin) * fraction;
        path += `M${lineX} ${y + topStaffY}V${y + bottomStaffY}`;
        boundary += measureLength;
      }
      elapsed += length;
    }
    barlines.setAttribute('d', path);
  }

  function pointerPosition(event) {
    const matrix = staff.getScreenCTM();
    if (!matrix) return;

    return new document.defaultView.DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }

  function pitchAt(localY, isRest) {
    const pitch = topStaffY + Math.round((localY - topStaffY) / noteStep) * noteStep;
    return isRest ? middleStaffY : Math.max(highestY, Math.min(lowestY, pitch));
  }

  function positionOnStaff(event) {
    const position = pointerPosition(event);
    if (!position) return;
    const row = Math.floor(position.y / systemHeight);
    const rowY = row * systemHeight;
    const localY = position.y - rowY;
    if (row < 0 || row >= systemCount || position.x < firstNoteX - 10 ||
        position.x > staffWidth - 8 ||
        localY < highestY - noteStep / 2 || localY > lowestY + noteStep / 2) return;

    const index = Math.max(0, Math.min(slotsPerSystem - 1, Math.round((position.x - firstNoteX) / noteSpacing)));
    const slot = row * slotsPerSystem + index;
    const note = scoreNotes.get(slot);
    const hitsNote = note && Math.abs(position.x - noteX(slot)) <= 10 &&
      Math.abs(localY - note.y) <= noteStep + 2;
    return { slot, rowY, pitch: pitchAt(localY, false), hitNote: hitsNote ? note : undefined };
  }

  function drawNote(group, { y, duration, rest, accidental, dotted }) {
    const x = 0;
    if (!rest) {
      let ledgerPath = '';
      for (let distance = staffSpace; distance <= ledgerCount * staffSpace; distance += staffSpace) {
        const above = topStaffY - distance;
        const below = bottomStaffY + distance;
        if (y <= above) ledgerPath += `M${x - 9} ${above}h18`;
        if (y >= below) ledgerPath += `M${x - 9} ${below}h18`;
      }
      if (ledgerPath) {
        const ledger = document.createElementNS(svgNamespace, 'path');
        ledger.setAttribute('d', ledgerPath);
        ledger.setAttribute('stroke', 'currentColor');
        group.append(ledger);
      }
    }

    const symbol = musicText(group, x, y, glyph(noteGlyph(duration, rest)));
    const bounds = symbol.getBBox();
    const left = x - bounds.width / 2;
    const right = x + bounds.width / 2;
    symbol.setAttribute('x', left - (bounds.x - x));

    if (!rest && accidental) {
      const mark = musicText(group, left, y, glyph(accidental));
      const markBounds = mark.getBBox();
      mark.setAttribute('x', left - 3 - (markBounds.x + markBounds.width - left));
    }

    if (!rest && duration < 4) {
      const down = y <= middleStaffY;
      const stemX = down ? left + 0.6 : right - 0.6;
      const stemY = y + (down ? 35 : -35);
      const stem = document.createElementNS(svgNamespace, 'path');
      stem.setAttribute('d', `M${stemX} ${y}V${stemY}`);
      stem.setAttribute('stroke', 'currentColor');
      stem.setAttribute('stroke-width', '1.2');
      group.append(stem);
      if (duration < 2) {
        musicText(group, stemX, stemY, glyph(0xE240 + (1 - duration) * 2 + Number(down)));
      }
    }

    if (dotted) {
      const dotY = (y - topStaffY) % staffSpace === 0 ? y - noteStep : y;
      musicText(group, right + 3, dotY, glyph(0xE1E7));
    }
  }

  function showPreview(note) {
    if (previewPosition?.slot === note.slot && previewPosition.y === note.y) return;
    previewPosition = { slot: note.slot, y: note.y };
    preview.replaceChildren();
    placeNote(preview, note.slot);
    drawNote(preview, note);
  }

  function previewPitch(note, event) {
    const canPlay = !note.rest && (event.pointerType !== 'touch' || audioContext?.state === 'running');
    if (canPlay) void auditionNote(note);
    return canPlay;
  }

  staff.addEventListener('pointerdown', event => {
    if (editTool !== 'drawing' || draft || event.button !== 0 || !event.isPrimary) return;
    const position = positionOnStaff(event);
    if (!position || (nextScoreSlot >= maxScoreSlots && !position.hitNote)) return;

    if (event.pointerType === 'mouse') event.preventDefault();
    selectNote(position.hitNote?.slot);
    const note = position.hitNote ? { ...position.hitNote } : {
      slot: nextScoreSlot, y: rest ? middleStaffY : position.pitch, duration, rest, accidental, dotted,
    };
    draft = {
      note, pointerId: event.pointerId, rowY: position.rowY, startPitch: position.pitch,
      hitNote: position.hitNote, editing: false, previewPlayed: false,
    };
    staff.setPointerCapture(event.pointerId);
    staff.classList.add('placing-note');
    clearPreview();
    if (!position.hitNote) showPreview(note);
    draft.previewPlayed = previewPitch(note, event);
  });

  function moveDraft(event) {
    const position = pointerPosition(event);
    if (!position) return;
    const pitch = pitchAt(position.y - draft.rowY, false);
    const { hitNote } = draft;
    const { note } = draft;
    if (note.rest || pitch === note.y || (hitNote && !draft.editing && pitch === draft.startPitch)) return;
    if (hitNote && !draft.editing) {
      draft.editing = true;
      replacedGroup = hitNote.group;
      replacedGroup.setAttribute('visibility', 'hidden');
    }

    note.y = pitch;
    showPreview(note);
    draft.previewPlayed = previewPitch(note, event);
  }

  staff.addEventListener('pointermove', event => {
    if (draft) {
      if (event.pointerId === draft.pointerId) moveDraft(event);
      return;
    }

    const position = editTool === 'drawing' && nextScoreSlot < maxScoreSlots &&
      event.pointerType !== 'touch' && positionOnStaff(event);
    if (position && !position.hitNote) {
      showPreview({ slot: nextScoreSlot, y: rest ? middleStaffY : position.pitch, duration, rest, accidental, dotted });
    } else {
      clearPreview();
    }
  });

  staff.addEventListener('pointerleave', () => {
    if (!draft) clearPreview();
  });

  staff.addEventListener('pointerup', event => {
    if (draft?.pointerId !== event.pointerId) return;
    moveDraft(event);
    const { note, editing, previewPlayed, hitNote } = draft;
    cancelDraft();
    if (hitNote && (!editing || note.y === hitNote.y)) {
      focusStaffRow(hitNote.slot);
      if (!previewPlayed) void auditionNote(hitNote);
      return;
    }
    commitNote(note, editing, previewPlayed);
  });

  function commitNote(note, editing, previewPlayed = false) {
    const { slot } = note;
    if (slot >= maxScoreSlots) return;

    const before = scoreNotes.get(slot);
    const group = document.createElementNS(svgNamespace, 'g');
    const after = { ...note, group };
    setScoreNote(slot, after);
    drawNote(group, after);
    if (!after.rest) keyboardPitch = after.y;
    focusStaffRow(slot);
    if (!previewPlayed) void auditionNote(after);
    if (!editing) {
      dotted = false;
      syncNoteTools();
    }
    recordChange(() => setScoreNote(slot, before), () => setScoreNote(slot, after));
  }

  for (const eventName of ['pointercancel', 'lostpointercapture']) {
    staff.addEventListener(eventName, event => {
      if (draft?.pointerId === event.pointerId) cancelDraft();
    });
  }

  function setScoreNote(slot, note) {
    stopPlayback();
    const previous = scoreNotes.get(slot);
    if (note) {
      if (previous) previous.group.replaceWith(note.group);
      else notes.append(note.group);
      scoreNotes.set(slot, note);
      placeNote(note.group, slot);
    } else {
      previous.group.remove();
      scoreNotes.delete(slot);
    }
    if (selectedSlot === slot) selectNote(slot);
    layoutScore();
  }

  function updateHistoryButtons() {
    undoButton.disabled = undoHistory.length === 0;
    redoButton.disabled = redoHistory.length === 0;
  }

  function recordChange(undo, redo) {
    undoHistory.push({ undo, redo });
    redoHistory.length = 0;
    updateHistoryButtons();
  }

  undoButton.addEventListener('click', () => {
    const change = undoHistory.pop();
    if (!change) return;
    cancelDraft();
    change.undo();
    redoHistory.push(change);
    updateHistoryButtons();
  });

  redoButton.addEventListener('click', () => {
    const change = redoHistory.pop();
    if (!change) return;
    cancelDraft();
    change.redo();
    undoHistory.push(change);
    updateHistoryButtons();
  });

  function removeNote(note) {
    const { slot } = note;
    setScoreNote(slot, undefined);
    recordChange(() => setScoreNote(slot, note), () => setScoreNote(slot, undefined));
  }

  staff.addEventListener('click', event => {
    if (editTool !== 'erasing') return;
    const note = positionOnStaff(event)?.hitNote;
    if (note) removeNote(note);
  });

  let keyboardPitch = middleStaffY;
  scoreArea.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || draft) return;
    const selected = scoreNotes.get(selectedSlot);
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        const entries = orderedScore();
        const direction = event.key === 'ArrowLeft' ? -1 : 1;
        const index = selected ? entries.indexOf(selected) + direction : direction === -1 ? entries.length - 1 : 0;
        const note = entries[index];
        selectNote(note?.slot);
        clearPreview();
        if (note) {
          focusStaffRow(note.slot);
          void auditionNote(note);
        }
        break;
      }
      case 'ArrowUp':
      case 'ArrowDown': {
        const direction = event.key === 'ArrowUp' ? -1 : 1;
        const pitch = pitchAt((selected?.y ?? keyboardPitch) + direction * noteStep, false);
        if (selected) {
          if (!selected.rest && pitch !== selected.y) updateSelected(selected, { y: pitch });
        } else {
          keyboardPitch = pitch;
          if (nextScoreSlot < maxScoreSlots) {
            showPreview({ slot: nextScoreSlot, y: rest ? middleStaffY : pitch, duration, rest, accidental, dotted });
            focusStaffRow(nextScoreSlot);
          }
        }
        break;
      }
      case 'Enter':
        if (!selected && editTool === 'drawing') {
          clearPreview();
          commitNote({ slot: nextScoreSlot, y: rest ? middleStaffY : keyboardPitch, duration, rest, accidental, dotted }, false);
        }
        break;
      case 'Backspace':
      case 'Delete':
        if (selected) removeNote(selected);
        else return;
        break;
      case 'Escape':
        selectNote();
        clearPreview();
        break;
      default:
        return;
    }

    event.preventDefault();
  });

  const pitchClasses = [0, 2, 4, 5, 7, 9, 11];
  const sharpOrder = [3, 0, 4, 1, 5, 2, 6];
  const flatOrder = [6, 2, 5, 1, 4, 0, 3];
  const alteration = { [0xE260]: -1, [0xE261]: 0, [0xE262]: 1, [0xE263]: 2, [0xE264]: -2 };
  const secondsPerBeat = 0.5;
  let audioContext;
  const pianoHarmonics = [1, 0.5, 0.3, 0.15, 0.08, 0.03];
  let activePlayback;
  let audition;

  function naturalPitch(step) {
    return 60 + Math.floor(step / 7) * 12 + pitchClasses[(step % 7 + 7) % 7];
  }

  function keyAlteration(step, fifths) {
    const degree = (step % 7 + 7) % 7;
    const order = fifths > 0 ? sharpOrder : flatOrder;
    return order.indexOf(degree) < Math.abs(fifths) ? Math.sign(fifths) : 0;
  }

  function pitchStep(y) {
    return 2 + (bottomStaffY - y) / noteStep;
  }

  function frequency(y, offset) {
    const midi = naturalPitch(pitchStep(y)) + offset;
    return 440 * 2 ** ((midi - 69) / 12);
  }

  let currentKey = 'C';
  let currentMeter = meter.value;
  key.value = currentKey;
  layoutScore();
  const observer = new document.defaultView.ResizeObserver(layoutScore);
  observer.observe(staff.parentElement);
  fontReady.then(() => {
    if (destroyed) return;
    cancelDraft();
    clearPreview();
    for (const note of scoreNotes.values()) {
      note.group.replaceChildren();
      drawNote(note.group, note);
    }
    layoutScore();
  });

  function tonic(name) {
    const step = 'CDEFGAB'.indexOf(name[0]);
    const offset = name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0;
    return { step, midi: naturalPitch(step) + offset };
  }

  function transposeScore(name, entries) {
    const source = tonic(currentKey);
    const target = tonic(name);
    const rawDelta = target.midi - source.midi;
    const nearestOctave = -Math.round(rawDelta / 12);
    const stepDelta = target.step - source.step;
    const fromFifths = keys.get(currentKey);
    const toFifths = keys.get(name);
    const octave = [nearestOctave, nearestOctave - 1, nearestOctave + 1].find(candidate =>
      entries.every(note => {
        if (note.rest) return true;
        const step = pitchStep(note.y) + stepDelta + candidate * 7;
        return step >= pitchStep(lowestY) && step <= pitchStep(highestY);
      })
    );
    if (octave === undefined) throw new RangeError(messages.transposeRange);

    const signs = [0xE264, 0xE260, 0xE261, 0xE262, 0xE263];
    const targetAccidentals = new Map();
    let previousMeasure = -1;
    return scoreTimeline(entries, fromFifths).map(({ note, offset: oldOffset, measure }) => {
      if (measure !== previousMeasure) {
        targetAccidentals.clear();
        previousMeasure = measure;
      }
      const step = pitchStep(note.rest ? note.pitchBeforeRest ?? note.y : note.y) + stepDelta + octave * 7;
      const y = bottomStaffY - (step - 2) * noteStep;
      if (note.rest) {
        return { ...note, pitchBeforeRest: Math.max(highestY, Math.min(lowestY, y)) };
      }

      const midi = naturalPitch(pitchStep(note.y)) + oldOffset;
      const offset = midi + rawDelta + octave * 12 - naturalPitch(step);
      const inherited = targetAccidentals.get(step) ?? keyAlteration(step, toFifths);
      const accidental = offset === inherited ? undefined : signs[offset + 2];
      if (offset !== inherited && accidental === undefined) throw new RangeError(messages.transposeAccidental);
      if (accidental !== undefined) targetAccidentals.set(step, offset);
      return { ...note, y, accidental, group: document.createElementNS(svgNamespace, 'g') };
    });
  }

  function applyScore(name, meterValue, entries) {
    stopPlayback();
    currentKey = name;
    key.value = name;
    currentMeter = meterValue;
    meter.value = meterValue;
    cancelDraft();
    clearPreview();
    scoreNotes.clear();
    notes.replaceChildren();
    for (const note of entries) {
      scoreNotes.set(note.slot, note);
      notes.append(note.group);
      placeNote(note.group, note.slot);
      if (!note.group.hasChildNodes()) drawNote(note.group, note);
    }
    selectNote();
    layoutScore();
  }

  function setKey(name) {
    if (!keys.has(name)) throw new RangeError('Tonalità non valida: ' + name);
    const nextKey = majorKeys[keys.get(name) + 7];
    if (nextKey === currentKey) return;
    const previousKey = currentKey;
    const previousNotes = orderedScore();
    const nextNotes = transposeScore(nextKey, previousNotes);
    const meterValue = currentMeter;
    applyScore(nextKey, meterValue, nextNotes);
    recordChange(
      () => applyScore(previousKey, meterValue, previousNotes),
      () => applyScore(nextKey, meterValue, nextNotes),
    );
  }

  key.addEventListener('change', () => {
    try {
      setKey(key.value);
    } catch (error) {
      key.value = currentKey;
      key.setCustomValidity(error.message);
      key.reportValidity();
      key.setCustomValidity('');
    }
  });

  function applyMeter(value) {
    stopPlayback();
    currentMeter = value;
    meter.value = value;
    layoutScore();
  }

  function setMeter(value) {
    if (!supportedMeters.has(value)) throw new RangeError('Metro non valido: ' + value);
    const previous = currentMeter;
    if (previous === value) return;
    applyMeter(value);
    recordChange(() => applyMeter(previous), () => applyMeter(value));
  }

  meter.addEventListener('change', () => setMeter(meter.value));

  const scoreFormat = 'micro-sheet';
  const scoreVersion = 1;
  const pitchNames = 'CDEFGAB';
  const accidentalCodes = new Map([
    ['bb', 0xE264], ['b', 0xE260], ['n', 0xE261], ['#', 0xE262], ['##', 0xE263],
  ]);
  const accidentalNames = new Map([...accidentalCodes].map(([name, code]) => [code, name]));

  function exportScore() {
    const entries = orderedScore().map(note => {
      const entry = { slot: note.slot, duration: durationValues[note.duration] };
      if (note.rest) {
        entry.rest = true;
      } else {
        const step = pitchStep(note.y);
        entry.pitch = pitchNames[(step % 7 + 7) % 7] + (4 + Math.floor(step / 7));
        if (note.accidental !== undefined) entry.accidental = accidentalNames.get(note.accidental);
      }
      if (note.dotted) entry.dotted = true;
      return entry;
    });
    return JSON.stringify({
      format: scoreFormat,
      version: scoreVersion,
      key: currentKey,
      meter: currentMeter,
      notes: entries,
    }, null, 2);
  }

  function importScore(text) {
    if (typeof text !== 'string') throw new TypeError('Lo spartito deve essere una stringa JSON.');
    const data = JSON.parse(text);
    if (!data || data.format !== scoreFormat || data.version !== scoreVersion) {
      throw new RangeError('Formato o versione dello spartito non supportati.');
    }
    if (!keys.has(data.key)) throw new RangeError('Tonalità non valida: ' + data.key);
    if (!supportedMeters.has(data.meter)) {
      throw new RangeError('Metro non valido: ' + data.meter);
    }
    if (!Array.isArray(data.notes) || data.notes.length > maxScoreSlots) {
      throw new RangeError('Elenco delle note non valido.');
    }

    const usedSlots = new Set();
    const nextNotes = data.notes.map((entry, index) => {
      const fail = reason => { throw new RangeError(`notes[${index}]: ${reason}`); };
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) fail('elemento non valido');
      const { slot, pitch, accidental, rest, dotted } = entry;
      if (!Number.isInteger(slot) || slot < 0 || slot >= maxScoreSlots) fail('posizione fuori intervallo');
      if (usedSlots.has(slot)) fail('posizione duplicata');
      usedSlots.add(slot);

      const duration = durationValues.indexOf(entry.duration);
      if (duration < 0) fail('durata non valida');
      if (rest !== undefined && typeof rest !== 'boolean') fail('pausa non valida');
      if (dotted !== undefined && typeof dotted !== 'boolean') fail('punto di valore non valido');

      let y = middleStaffY;
      if (rest) {
        if (pitch !== undefined || accidental !== undefined) fail('una pausa non può avere altezza o alterazione');
      } else {
        if (typeof pitch !== 'string' || pitch.length !== 2 || !/^[A-G][3-5]$/.test(pitch)) fail('altezza non valida');
        const step = (Number(pitch[1]) - 4) * 7 + pitchNames.indexOf(pitch[0]);
        y = bottomStaffY - (step - 2) * noteStep;
        if (y < highestY || y > lowestY) fail('altezza fuori pentagramma');
        if (accidental !== undefined && !accidentalCodes.has(accidental)) fail('alterazione non valida');
      }

      return {
        slot, duration, y, rest: rest ?? false, dotted: dotted ?? false,
        accidental: accidentalCodes.get(accidental),
        group: document.createElementNS(svgNamespace, 'g'),
      };
    });

    const previous = [currentKey, currentMeter, orderedScore()];
    const next = [majorKeys[keys.get(data.key) + 7], data.meter, nextNotes];
    const applyImport = score => applyScore(...score);
    applyImport(next);
    recordChange(() => applyImport(previous), () => applyImport(next));
  }

  function showPlayback(playing) {
    const label = playing ? messages.stop : messages.play;
    playbackButton.textContent = playing ? '■' : '▶';
    playbackButton.setAttribute('aria-label', label);
    playbackButton.title = label;
  }

  function stopPlayback() {
    const playback = activePlayback;
    if (!playback) return;
    activePlayback = undefined;
    clearInterval(playback.timer);
    playback.output.disconnect();
    for (const source of playback.voices) source.stop();
    showPlayback(false);
  }

  function scheduleNote(note, offset, start, length, { output, voices }) {
    const fundamental = frequency(note.y, offset);
    pianoHarmonics.forEach((amplitude, index) => {
      const oscillator = audioContext.createOscillator();
      const envelope = audioContext.createGain();
      const floor = 0.0001;
      const peak = amplitude * 0.2;
      const attack = 0.005;
      const decay = 2.5 / (1 + index * 0.5);
      const duration = Math.min(length, decay);
      const release = Math.min(duration, length - 0.025);
      const releaseGain = peak * (floor / peak) ** ((release - attack) / (decay - attack));

      oscillator.type = 'sine';
      oscillator.frequency.value = fundamental * (index + 1);
      oscillator.connect(envelope);
      envelope.connect(output);
      envelope.gain.setValueAtTime(floor, start);
      envelope.gain.exponentialRampToValueAtTime(peak, start + attack);
      envelope.gain.exponentialRampToValueAtTime(releaseGain, start + release);
      if (release < duration) {
        envelope.gain.exponentialRampToValueAtTime(floor, start + duration);
      }

      oscillator.onended = () => {
        voices.delete(oscillator);
        oscillator.disconnect();
        envelope.disconnect();
      };
      voices.add(oscillator);
      oscillator.start(start);
      oscillator.stop(start + duration);
    });
  }

  function unlockAudio() {
    audioContext ??= new document.defaultView.AudioContext();
    if (audioContext.state !== 'running') void audioContext.resume().catch(() => {});
  }

  // Safari can require a completed touch or a toolbar click before starting audio.
  staff.addEventListener('touchend', unlockAudio, { passive: true });
  root.querySelector('.tools').addEventListener('click', unlockAudio, { capture: true });

  async function auditionNote(note) {
    if (audition) {
      for (const voice of audition.voices) voice.stop();
      audition = undefined;
    }
    if (note.rest) return;

    audioContext ??= new document.defaultView.AudioContext();
    const current = { output: audioContext.destination, voices: new Set() };
    audition = current;
    try {
      await audioContext.resume();
    } catch {
      if (audition === current) audition = undefined;
      return;
    }
    if (audition !== current) return;

    const length = Math.min(0.35, secondsPerBeat * quarterBeats(note));
    const prefix = orderedScore().filter(entry => entry.slot < note.slot);
    prefix.push(note);
    const { offset } = scoreTimeline(prefix, keys.get(key.value)).at(-1);
    scheduleNote(note, offset, audioContext.currentTime, length, current);
  }

  async function playScore() {
    if (!scoreNotes.size) return;
    audioContext ??= new document.defaultView.AudioContext();
    const output = audioContext.createGain();
    output.connect(audioContext.destination);
    const playback = { output, voices: new Set() };
    activePlayback = playback;
    showPlayback(true);

    try {
      await audioContext.resume();
    } catch {
      if (activePlayback === playback) stopPlayback();
      return;
    }
    if (activePlayback !== playback) return;

    const timeline = scoreTimeline(orderedScore(), keys.get(key.value));
    if (!timeline.length) {
      stopPlayback();
      return;
    }
    const start = audioContext.currentTime + 0.03;
    const finalNote = timeline.at(-1);
    const end = start + (finalNote.start + finalNote.length) * secondsPerBeat;
    let nextIndex = 0;
    function scheduleUpcoming() {
      const now = audioContext.currentTime;
      const horizon = now + 0.15;
      while (nextIndex < timeline.length) {
        const { note, offset, start: beat, length } = timeline[nextIndex];
        const time = start + beat * secondsPerBeat;
        if (time > horizon) break;
        nextIndex++;
        const remaining = time + length * secondsPerBeat - Math.max(now, time);
        if (!note.rest && remaining >= 0.03) {
          scheduleNote(note, offset, Math.max(time, now), remaining, playback);
        }
      }
      if (nextIndex === timeline.length) clearInterval(playback.timer);
    }
    playback.timer = setInterval(scheduleUpcoming, 40);
    scheduleUpcoming();

    // The silent source keeps playback active through any final rest.
    const finish = audioContext.createConstantSource();
    finish.offset.value = 0;
    finish.connect(output);
    playback.voices.add(finish);
    finish.onended = () => {
      playback.voices.delete(finish);
      finish.disconnect();
      if (activePlayback === playback) stopPlayback();
    };
    finish.start();
    finish.stop(end);
  }

  playbackButton.addEventListener('click', () => {
    if (activePlayback) stopPlayback();
    else void playScore();
  });

  setLanguage(initialLanguage);

  return {
    setKey, getKey: () => currentKey, setMeter, exportScore, importScore,
    setLanguage, getLanguage: () => language,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelDraft();
      stopPlayback();
      audition = undefined;
      observer.disconnect();
      if (audioContext) void audioContext.close().catch(() => {});
      root.host.remove();
    },
  };
}
