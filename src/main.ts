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
import { basename, dirname, imageMimeType, joinPath, stripExtension } from './paths';

const APP_NAME = 'PixelClean';
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'];
const SAMPLE_LABEL = 'Sprite de test';

/** Menu commands the Rust side sends (`src-tauri/src/menu.rs`). */
type MenuCommand = 'open' | 'save' | 'save-as' | 'export' | 'quit';

/** The document: the image in the editor and where its cleaned PNG goes. */
interface DocumentState {
  /** An image is loaded in the editor. */
  hasImage: boolean;
  /** Name shown in the title (file name, or a label for a pasted image / the test sprite). */
  name: string;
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
// Standalone: the editor keeps its own header actions (Importer, Sprite de test, Exporter PNG), which this host
// routes to the same native actions as the menu (see `connectEditorActions`).
editor.mode = 'standalone';
editor.headingLevel = 2;
editor.workerUrl = workerUrl;
// Remembers the last settings and the user presets (WebView storage of the app).
editor.persist = true;
document.querySelector('#app')?.replaceChildren(editor);

const doc: DocumentState = { hasImage: false, name: '', sourcePath: null, savePath: null, dirty: false };
let pngSettings: PngExportSettings = { ...DEFAULT_PNG_EXPORT };
/** While positive, the `pcChange` events come from loading an image, not from the user. */
let loading = 0;
/** Bumped at each change of the settings: a save only clears `dirty` if nothing changed meanwhile. */
let revision = 0;
/** Bumped at each image load: a slower, older load does not overwrite a newer one. */
let loadSeq = 0;
/** The editor is loading its test sprite (until its first result). */
let loadingSample = false;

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
  }
}

/**
 * The editor's own actions, made consistent with the native menu:
 * - « Importer » opens the native dialog (Fichier → Ouvrir) instead of the WebView's file input, so that the path is
 *   known (title, default save folder, Enregistrer);
 * - « Exporter PNG » (header) and the PNG button of the Export panel are Fichier → Enregistrer: the cleaned PNG is
 *   written to disk (to the current file, else after a save dialog). The palette exports (.gpl, .hex, .pal) go
 *   through a save dialog;
 * - « Sprite de test » loads the sample as a new, untitled document (after confirming unsaved changes).
 */
function connectEditorActions(): void {
  let sampleConfirmed = false;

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
        return;
      }

      const trigger = target.closest('ds-trigger');
      if (!trigger || !editor.contains(trigger) || trigger.textContent?.trim() !== SAMPLE_LABEL) return;
      if (sampleConfirmed) {
        // Second pass, after the confirmation: let the editor load its sample.
        sampleConfirmed = false;
        beginSampleLoad();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      void confirmDiscard().then((ok) => {
        if (!ok) return;
        sampleConfirmed = true;
        (trigger as HTMLElement).click();
      });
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

  editor.addEventListener('pcResult', () => {
    if (!loadingSample) return;
    loadingSample = false;
    loading = Math.max(0, loading - 1);
    setDocument({ hasImage: true, name: SAMPLE_LABEL, sourcePath: null, savePath: null, dirty: false });
  });

  editor.addEventListener('pcError', (event) => {
    // The editor shows the message in a toast; a failed sample load must not leave `loading` set.
    if (event.detail.kind === 'image' && loadingSample) {
      loadingSample = false;
      loading = Math.max(0, loading - 1);
    }
  });
}

function beginSampleLoad(): void {
  if (loadingSample) return;
  loadSeq++;
  loadingSample = true;
  loading++;
}

/** Ctrl/Cmd+E: shows the Export panel (scale, indexed or RGBA PNG, output size, palette files) and focuses it. */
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
    title: 'Ouvrir une image pixel art',
    multiple: false,
    directory: false,
    defaultPath: doc.sourcePath ? dirname(doc.sourcePath) || undefined : undefined,
    filters: [{ name: 'Images (PNG, JPEG, WebP)', extensions: IMAGE_EXTENSIONS }],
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
    await showError(`Impossible de lire « ${basename(path)} ».`, error);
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
  await loadImage(input, { name: 'Image collée', sourcePath: null });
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

async function loadImage(input: PcImageInput, info: { name: string; sourcePath: string | null }): Promise<void> {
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
    await message('Ouvrez d’abord une image à nettoyer.', { title: APP_NAME, kind: 'info' });
    return false;
  }

  let bytes: Uint8Array;
  try {
    bytes = encodeResultPng(current.result, pngSettings);
  } catch (error) {
    await showError('Impossible d’encoder le PNG.', error);
    return false;
  }

  let target = saveAs ? null : doc.savePath;
  if (!target) {
    target = await save({
      title: 'Enregistrer le PNG nettoyé',
      defaultPath: defaultSavePath(),
      filters: [{ name: 'Image PNG', extensions: ['png'] }],
    });
    if (!target) return false;
  }

  try {
    await writeFile(target, bytes);
  } catch (error) {
    await showError(`Impossible d’enregistrer « ${basename(target)} ».`, error);
    return false;
  }

  doc.savePath = target;
  doc.name = basename(target);
  setDirty(revision !== startRevision);
  updateTitle();
  return true;
}

/** A palette file of the Export panel (.gpl, .hex, .pal), written after a save dialog. */
async function exportPaletteFile(file: ExportFile): Promise<void> {
  const ext = file.kind;
  const target = await save({
    title: 'Exporter la palette',
    defaultPath: siblingPath(`${documentStem()}.${ext}`),
    filters: [{ name: `Palette (.${ext})`, extensions: [ext] }],
  });
  if (!target) return;
  const bytes = typeof file.data === 'string' ? new TextEncoder().encode(file.data) : file.data;
  try {
    await writeFile(target, bytes);
  } catch (error) {
    await showError(`Impossible d’enregistrer « ${basename(target)} ».`, error);
  }
}

function documentStem(): string {
  const name = doc.sourcePath ? basename(doc.sourcePath) : doc.name;
  const stem = stripExtension(name).trim();
  return stem && stem !== SAMPLE_LABEL ? stem : 'pixelclean';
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

function updateTitle(): void {
  const title = doc.hasImage ? `${doc.dirty ? '• ' : ''}${doc.name} — ${APP_NAME}` : APP_NAME;
  document.title = title;
  if (isTauri()) void getCurrentWindow().setTitle(title);
}

/**
 * Before replacing or closing a document with unsaved changes: « Enregistrer » (then go on only if it was saved),
 * « Ne pas enregistrer » or « Annuler ». Resolves to whether the caller may go on.
 */
async function confirmDiscard(): Promise<boolean> {
  if (!doc.hasImage || !doc.dirty) return true;
  const labels = { yes: 'Enregistrer', no: 'Ne pas enregistrer', cancel: 'Annuler' };
  const answer = await message(`Les modifications de « ${doc.name} » n’ont pas été enregistrées.`, {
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
