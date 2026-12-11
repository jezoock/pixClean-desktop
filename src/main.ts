import './style.css';

import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { readImage } from '@tauri-apps/plugin-clipboard-manager';
import { message, open, save } from '@tauri-apps/plugin-dialog';
import { readFile, writeFile } from '@tauri-apps/plugin-fs';
import type { ExportFile, PcImageInput, PixelBuffer } from 'pixelclean';
import { defineCustomElement } from 'pixelclean/components/pc-editor.js';
// The engine worker, emitted by Vite as an asset of the app: same origin as the page in `tauri dev`
// (the Vite server) and in the packaged app (the Tauri protocol), allowed by `worker-src 'self'`.
import workerUrl from 'pixelclean/worker?url';

import {
  DEFAULT_PNG_EXPORT,
  encodeResultPng,
  pngSettingsFrom,
  scaleSuffix,
  type ExportSettingsDetail,
  type PngExportSettings,
} from './export-png';
import {
  currentLanguage,
  currentPreference,
  initLanguage,
  onLanguageChange,
  setPreference,
  t,
  type LanguagePreference,
} from './i18n';
import { basename, dirname, imageMimeType, joinPath, stripExtension } from './paths';

const APP_NAME = 'PixelClean';
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'];

/** Menu commands the Rust side sends (`src-tauri/src/menu.rs`). */
type MenuCommand = 'open' | 'save' | 'save-as' | 'export' | 'quit' | 'lang-auto' | 'lang-fr' | 'lang-en';

/** The language choices of the menu "Affichage → Langue". */
const LANGUAGE_COMMANDS: Readonly<Record<'lang-auto' | 'lang-fr' | 'lang-en', LanguagePreference>> = {
  'lang-auto': 'auto',
  'lang-fr': 'fr',
  'lang-en': 'en',
};

/** The document: the image in the editor and where its cleaned PNG goes. */
interface DocumentState {
  /** An image is loaded in the editor. */
  hasImage: boolean;
  /** Name shown in the title: the file name, or `null` for a pasted image (named in the current language). */
  name: string | null;
  /** The file the image was opened from, if any: its folder and name give the default save path. */
  sourcePath: string | null;
  /** The PNG "Enregistrer" writes to, once it has been saved (else it asks, as "Enregistrer sous…"). */
  savePath: string | null;
  /** Settings changed since the image was opened or last saved. */
  dirty: boolean;
}

/** Defines `<pc-editor>` and the dot-stash elements it renders (each one only if not already defined). */
defineCustomElement();

const editor = document.createElement('pc-editor');
// Standalone: the editor keeps its own header actions (Importer, Exporter PNG), which this host routes to the same
// native actions as the menu (see `connectEditorActions`).
editor.mode = 'standalone';
editor.headingLevel = 2;
editor.workerUrl = workerUrl;
// Remembers the last settings and the user presets (WebView storage of the app).
editor.persist = true;
// The language: the remembered choice, else the one of the system. The editor, the dialogs and the menus follow it.
initLanguage();
editor.locale = currentLanguage();
document.documentElement.lang = currentLanguage();
document.querySelector('#app')?.replaceChildren(editor);

const doc: DocumentState = { hasImage: false, name: '', sourcePath: null, savePath: null, dirty: false };
let pngSettings: PngExportSettings = { ...DEFAULT_PNG_EXPORT };
/** While positive, the `pcChange` events come from loading an image, not from the user. */
let loading = 0;
/** Bumped at each change of the settings: a save only clears `dirty` if nothing changed meanwhile. */
let revision = 0;
/** Bumped at each image load: a slower, older load does not overwrite a newer one. */
let loadSeq = 0;

if (isTauri()) {
  void startDesktop().catch((error: unknown) => console.error('PixelClean desktop init failed', error));
} else {
  // `npm run dev:web` in a browser: the editor works on its own (its import, paste, drop and download).
  console.info('PixelClean: not running in Tauri, native integration disabled.');
}

async function startDesktop(): Promise<void> {
  const appWindow = getCurrentWindow();

  connectEditorActions();
  connectDocumentTracking();
  connectLanguage();

  window.addEventListener('paste', onPaste, true);
  blockHtmlFileDrops();

  await listen<MenuCommand>('pixclean://menu', (event) => {
    void runMenuCommand(event.payload);
  });
  await listen<string>('pixclean://open-file', (event) => {
    void openPath(event.payload);
  });
  await appWindow.onCloseRequested(async (event) => {
    if (!(await confirmDiscard())) event.preventDefault();
  });

  updateTitle();
  syncMenuLanguage();

  // The image the app was launched with ("Open with", command line), if any.
  const pending = await invoke<string | null>('frontend_ready');
  if (pending) await openPath(pending);
}

// ---------------------------------------------------------------------------------------------------------------
// Menu and editor actions
// ---------------------------------------------------------------------------------------------------------------

async function runMenuCommand(command: MenuCommand): Promise<void> {
  switch (command) {
    case 'open':
      return openWithDialog();
    case 'save':
      await saveDocument(false);
      return;
    case 'save-as':
      await saveDocument(true);
      return;
    case 'export':
      return revealExportPanel();
    case 'quit':
      // Goes through `onCloseRequested`: unsaved changes are confirmed first.
      return getCurrentWindow().close();
    case 'lang-auto':
    case 'lang-fr':
    case 'lang-en':
      // The native menu toggled the clicked item itself: it is built again even if the choice is the same.
      refreshMenuLanguage = true;
      setPreference(LANGUAGE_COMMANDS[command]);
      return;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Language
// ---------------------------------------------------------------------------------------------------------------

/**
 * Keeps everything on the language of the app (the remembered choice, else the system's): `<pc-editor>` (its `locale`
 * is given the resolved language, which is what its own `'auto'` would pick), the `lang` of the page, the window
 * title and the native menu. With « Auto », a change of the system languages is followed.
 */
function connectLanguage(): void {
  onLanguageChange(() => {
    editor.locale = currentLanguage();
    document.documentElement.lang = currentLanguage();
    updateTitle();
    syncMenuLanguage();
  });
  window.addEventListener('languagechange', () => {
    if (currentPreference() === 'auto') setPreference('auto', { remember: false });
  });
}

/** Set by a click in the menu "Langue": the next `syncMenuLanguage` makes the Rust side build the menu again. */
let refreshMenuLanguage = false;

/** Tells the Rust side which language the native menus are in and which choice is checked in "Langue". */
function syncMenuLanguage(): void {
  if (!isTauri()) return;
  const refresh = refreshMenuLanguage;
  refreshMenuLanguage = false;
  void invoke('set_language', { language: currentLanguage(), preference: currentPreference(), refresh }).catch(
    (error: unknown) => console.error('PixelClean: the menu language could not be set', error),
  );
}

/**
 * The editor's own actions, made consistent with the native menu:
 * - « Importer » opens the native dialog (Fichier → Ouvrir) instead of the WebView's file input, so that the path is
 *   known (title, default save folder, Enregistrer);
 * - « Exporter PNG » (header) and the PNG button of the Export panel are Fichier → Enregistrer: the cleaned PNG is
 *   written to disk (to the current file, else after a save dialog). The palette exports (.gpl, .hex, .pal) of the
 *   Palette panel go through a save dialog. All of them are `pcExport` events, which bubble up to the editor.
 */
function connectEditorActions(): void {
  editor.addEventListener(
    'click',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      // `fileInput.click()` of « Importer »: cancelling the click keeps the WebView's file chooser closed.
      if (target instanceof HTMLInputElement && target.type === 'file') {
        event.preventDefault();
        event.stopPropagation();
        void openWithDialog();
      }
    },
    true,
  );

  editor.addEventListener('pcExport', (event) => {
    const file = (event as CustomEvent<ExportFile>).detail;
    event.preventDefault(); // no download link in a WebView: the host writes the file
    if (file.kind === 'png') {
      void saveDocument(false);
    } else {
      void exportPaletteFile(file);
    }
  });
}

/** Follows the settings of the document (dirty state) and the PNG settings of the Export panel. */
function connectDocumentTracking(): void {
  editor.addEventListener('pcChange', () => {
    revision++;
    if (loading > 0 || !doc.hasImage) return;
    setDirty(true);
  });

  editor.addEventListener('pcExportSettingsChange', (event) => {
    pngSettings = pngSettingsFrom((event as CustomEvent<ExportSettingsDetail>).detail);
    revision++;
    if (loading === 0 && doc.hasImage) setDirty(true);
  });

  // `pcError` is left to the editor: it shows its message, in its language, in a toast (`detail.code` tells a host
  // which error it was). The errors of the app itself (reading, encoding, writing a file) are `showError`.
}

/** Ctrl/Cmd+E: shows the Export panel (scale, indexed or RGBA PNG, output size) and focuses it. */
function revealExportPanel(): void {
  const settings = editor.querySelector('pc-export-settings');
  if (!settings) return;
  const panel = settings.closest('ds-panel') as (HTMLElement & { expanded?: boolean }) | null;
  if (panel) panel.expanded = true;
  requestAnimationFrame(() => {
    (panel ?? settings).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    settings
      .querySelector<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')
      ?.focus({ preventScroll: true });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Opening images
// ---------------------------------------------------------------------------------------------------------------

async function openWithDialog(): Promise<void> {
  if (!(await confirmDiscard())) return;
  const selected = await open({
    title: t('dialog.open.title'),
    multiple: false,
    directory: false,
    defaultPath: doc.sourcePath ? dirname(doc.sourcePath) || undefined : undefined,
    filters: [{ name: t('dialog.open.filter'), extensions: IMAGE_EXTENSIONS }],
  });
  if (typeof selected === 'string') await openPath(selected, { confirmed: true });
}

/** Opens an image file (dialog, command line, "Open with", drop): the Rust side has allowed this path in the fs scope. */
async function openPath(path: string, { confirmed = false } = {}): Promise<void> {
  if (!confirmed && !(await confirmDiscard())) return;
  let bytes: Uint8Array;
  try {
    bytes = await readFile(path);
  } catch (error) {
    await showError(t('error.read', { name: basename(path) }), error);
    return;
  }
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: imageMimeType(path) });
  await loadImage(blob, { name: basename(path), sourcePath: path });
}

/** Ctrl/Cmd+V: an image file of the clipboard, else the clipboard image read by the native plugin. */
function onPaste(event: ClipboardEvent): void {
  const file = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
  if (file) {
    // Before `<pc-editor>`'s own paste listener: the host tracks the document.
    event.preventDefault();
    event.stopPropagation();
    void pasteImage(file);
    return;
  }
  if (isEditable(event.target)) return; // text pasted in a field (hex colour, preset name…)
  event.preventDefault();
  event.stopPropagation();
  void pasteFromNativeClipboard();
}

/**
 * Dropped files are handled natively (`dragDropEnabled`): the Rust side gets their paths, allows the image in the fs
 * scope and sends it as `pixclean://open-file`. A WebView that would also deliver the HTML5 drop must not let
 * `<pc-editor>` import the file a second time (without its path), nor navigate to it.
 */
function blockHtmlFileDrops(): void {
  const carriesFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
  for (const type of ['dragenter', 'dragover'] as const) {
    window.addEventListener(type, (event) => {
      if (carriesFiles(event)) event.stopPropagation();
    }, true);
  }
  window.addEventListener('drop', (event) => {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}

async function pasteImage(input: PcImageInput): Promise<void> {
  if (!(await confirmDiscard())) return;
  await loadImage(input, { name: null, sourcePath: null });
}

async function pasteFromNativeClipboard(): Promise<void> {
  let pixels: PixelBuffer;
  try {
    const image = await readImage();
    try {
      const [{ width, height }, rgba] = await Promise.all([image.size(), image.rgba()]);
      pixels = { width, height, data: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength) };
    } finally {
      void image.close();
    }
  } catch {
    return; // no image in the clipboard: nothing to paste
  }
  await pasteImage(pixels);
}

async function loadImage(input: PcImageInput, info: { name: string | null; sourcePath: string | null }): Promise<void> {
  const seq = ++loadSeq;
  loading++;
  try {
    await editor.setImage(input);
  } catch {
    return; // unreadable image: the editor has shown why (toast, pcError)
  } finally {
    loading = Math.max(0, loading - 1);
  }
  if (seq !== loadSeq) return;
  setDocument({ hasImage: true, name: info.name, sourcePath: info.sourcePath, savePath: null, dirty: false });
}

// ---------------------------------------------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------------------------------------------

/**
 * Fichier → Enregistrer / Enregistrer sous…, « Exporter PNG »: encodes the current result with the PNG settings of the
 * Export panel and writes it. Resolves to whether the file was written.
 */
async function saveDocument(saveAs: boolean): Promise<boolean> {
  const startRevision = revision;
  const current = await editor.getResult();
  if (!current) {
    await message(t('dialog.openFirst'), { title: APP_NAME, kind: 'info' });
    return false;
  }

  let bytes: Uint8Array;
  try {
    bytes = encodeResultPng(current.result, pngSettings);
  } catch (error) {
    await showError(t('error.encode'), error);
    return false;
  }

  let target = saveAs ? null : doc.savePath;
  if (!target) {
    target = await save({
      title: t('dialog.save.title'),
      defaultPath: defaultSavePath(),
      filters: [{ name: t('dialog.save.filter'), extensions: ['png'] }],
    });
    if (!target) return false;
  }

  try {
    await writeFile(target, bytes);
  } catch (error) {
    await showError(t('error.write', { name: basename(target) }), error);
    return false;
  }

  doc.savePath = target;
  doc.name = basename(target);
  setDirty(revision !== startRevision);
  updateTitle();
  return true;
}

/** A palette file of the Palette panel (.gpl, .hex, .pal), written after a save dialog. */
async function exportPaletteFile(file: ExportFile): Promise<void> {
  const ext = file.kind;
  const target = await save({
    title: t('dialog.palette.title'),
    defaultPath: siblingPath(`${documentStem()}.${ext}`),
    filters: [{ name: t('dialog.palette.filter', { ext }), extensions: [ext] }],
  });
  if (!target) return;
  const bytes = typeof file.data === 'string' ? new TextEncoder().encode(file.data) : file.data;
  try {
    await writeFile(target, bytes);
  } catch (error) {
    await showError(t('error.write', { name: basename(target) }), error);
  }
}

function documentStem(): string {
  const name = doc.sourcePath ? basename(doc.sourcePath) : doc.name;
  const stem = name ? stripExtension(name).trim() : '';
  return stem || 'pixelclean';
}

/** A file next to the opened image (or the last saved PNG), else a bare name (the dialog picks the folder). */
function siblingPath(name: string): string {
  const reference = doc.savePath ?? doc.sourcePath;
  return reference ? joinPath(dirname(reference), name) : name;
}

function defaultSavePath(): string {
  if (doc.savePath) return doc.savePath;
  return siblingPath(`${documentStem()}-clean${scaleSuffix(pngSettings)}.png`);
}

// ---------------------------------------------------------------------------------------------------------------
// Document state, title, confirmations
// ---------------------------------------------------------------------------------------------------------------

function setDocument(next: DocumentState): void {
  Object.assign(doc, next);
  updateTitle();
}

function setDirty(dirty: boolean): void {
  if (doc.dirty === dirty) return;
  doc.dirty = dirty;
  updateTitle();
}

/** The name of the document, a pasted image being named in the current language. */
function displayName(): string {
  return doc.name ?? t('doc.pasted');
}

function updateTitle(): void {
  const title = doc.hasImage ? `${doc.dirty ? '• ' : ''}${displayName()} — ${APP_NAME}` : APP_NAME;
  document.title = title;
  if (isTauri()) void getCurrentWindow().setTitle(title);
}

/**
 * Before replacing or closing a document with unsaved changes: « Enregistrer » (then go on only if it was saved),
 * « Ne pas enregistrer » or « Annuler ». Resolves to whether the caller may go on.
 */
async function confirmDiscard(): Promise<boolean> {
  if (!doc.hasImage || !doc.dirty) return true;
  const labels = { yes: t('dialog.discard.save'), no: t('dialog.discard.dontSave'), cancel: t('dialog.discard.cancel') };
  const answer = await message(t('dialog.discard.message', { name: displayName() }), {
    title: APP_NAME,
    kind: 'warning',
    buttons: labels,
  });
  if (answer === labels.yes || answer === 'Yes') return saveDocument(false);
  return answer === labels.no || answer === 'No';
}

async function showError(text: string, error: unknown): Promise<void> {
  console.error(text, error);
  const detail = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  await message(detail ? `${text}\n\n${detail}` : text, { title: APP_NAME, kind: 'error' });
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}
