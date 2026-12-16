import { mountEditor } from './main.js';
import { translations } from './i18n.js';

const stylesheet = new URL('./style.css', import.meta.url);
const fontUrl = 'https://cdn.jsdelivr.net/gh/steinbergmedia/bravura@a83fd92/redist/woff/Bravura.woff2';
const fonts = new WeakMap();

const editorMarkup = `
<section class="micro-sheet">
  <section class="tools" data-i18n-aria="tools" aria-label="Tools">
    <div class="edit-tools" role="group" data-i18n-aria="edit" aria-label="Editing and playback">
      <button id="playback" type="button" aria-label="Play" title="Play">▶</button>
      <button id="undo" type="button" data-i18n-aria="undo" aria-label="Undo" title="Undo" disabled>↶</button>
      <button id="redo" type="button" data-i18n-aria="redo" aria-label="Redo" title="Redo" disabled>↷</button>
      <button id="pencil" type="button" aria-pressed="true" title="Pencil" data-i18n-aria="pencil" aria-label="Pencil">✎</button>
      <button id="eraser" type="button" aria-pressed="false" title="Eraser" data-i18n-aria="eraser" aria-label="Eraser">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m3 14 9-9a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-7 7H9l-6-4a2 2 0 0 1 0-2Zm4-4 8 8m-2 2h8"
                fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        </svg>
      </button>
    </div>
    <div id="durations" class="symbols" role="group" data-i18n-aria="duration" aria-label="Note duration"></div>
    <div class="notation-tools">
      <div id="modifiers" class="symbols" role="group" data-i18n-aria="modifiers" aria-label="Dot and rest"></div>
      <div id="accidentals" class="symbols" role="group" data-i18n-aria="accidentals" aria-label="Accidentals"></div>
    </div>
    <div class="score-settings">
      <select id="meter" data-i18n-aria="meter" aria-label="Meter">
        <option selected>4/4</option>
        <option>3/4</option>
      </select>
      <select id="key" data-i18n-aria="key" aria-label="Key"></select>
    </div>
  </section>
  <section class="score" data-i18n-aria="score" aria-label="Staff" tabindex="0">
    <svg id="staff" class="drawing" viewBox="0 0 760 160" role="img" data-i18n-aria="treble" aria-label="Treble-clef staff">
      <g id="systems"></g>
      <path id="barlines" fill="none" stroke="currentColor" />
      <path id="next-note" d="M0 50V110" fill="none" aria-hidden="true" />
      <g id="notes"></g>
      <g id="preview" aria-hidden="true"></g>
    </svg>
  </section>
</section>
`;

function loadBravura(document) {
  if (!document.fonts || !document.defaultView?.FontFace) return Promise.resolve();
  if (!fonts.has(document)) {
    const font = new document.defaultView.FontFace('Bravura', `local("Bravura"), url("${fontUrl}") format("woff2")`);
    document.fonts.add(font);
    fonts.set(document, font.load().catch(() => {}));
  }
  return fonts.get(document);
}

export function createMicroSheet(container, { language = 'en' } = {}) {
  if (container?.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
    throw new TypeError('An HTML container element is required.');
  }
  if (typeof language !== 'string' || !Object.hasOwn(translations, language)) {
    throw new RangeError('Unsupported language: ' + language);
  }

  const document = container.ownerDocument;
  const host = document.createElement('div');
  host.lang = language;
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = editorMarkup;
  const shell = root.querySelector('.micro-sheet');
  shell.style.visibility = 'hidden';

  const styles = document.createElement('link');
  styles.rel = 'stylesheet';
  styles.href = stylesheet.href;
  for (const event of ['load', 'error']) {
    styles.addEventListener(event, () => { shell.style.visibility = ''; }, { once: true });
  }
  root.prepend(styles);
  container.append(host);

  try {
    return mountEditor(root, language, loadBravura(document));
  } catch (error) {
    host.remove();
    throw error;
  }
}
