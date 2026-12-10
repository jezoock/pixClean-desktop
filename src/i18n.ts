/**
 * The languages of the application itself: the texts of the native dialogs, the window title and (through the Rust
 * side, see `src-tauri/src/i18n.rs`) the native menus. The interface of `<pc-editor>` has its own catalog, driven by
 * its `locale` property, which this module keeps on the same language.
 */

/** A language the application is translated in. English is the fallback of any other system language. */
export type Language = 'fr' | 'en';

/** What the user chose: a language, or `auto` to follow the language of the system. */
export type LanguagePreference = 'auto' | Language;

export const LANGUAGES: readonly Language[] = ['fr', 'en'];
export const FALLBACK_LANGUAGE: Language = 'en';

/** Where the choice is remembered (the WebView storage of the app, like the settings of `<pc-editor>`). */
export const PREFERENCE_STORAGE_KEY = 'pixclean.language';

const fr = {
  'doc.pasted': 'Image collée',
  'dialog.open.title': 'Ouvrir une image pixel art',
  'dialog.open.filter': 'Images (PNG, JPEG, WebP)',
  'dialog.save.title': 'Enregistrer le PNG nettoyé',
  'dialog.save.filter': 'Image PNG',
  'dialog.palette.title': 'Exporter la palette',
  'dialog.palette.filter': 'Palette (.{ext})',
  'dialog.openFirst': 'Ouvrez d’abord une image à nettoyer.',
  'dialog.discard.message': 'Les modifications de « {name} » n’ont pas été enregistrées.',
  'dialog.discard.save': 'Enregistrer',
  'dialog.discard.dontSave': 'Ne pas enregistrer',
  'dialog.discard.cancel': 'Annuler',
  'error.read': 'Impossible de lire « {name} ».',
  'error.encode': 'Impossible d’encoder le PNG.',
  'error.write': 'Impossible d’enregistrer « {name} ».',
} as const;

type MessageKey = keyof typeof fr;

const en: Record<MessageKey, string> = {
  'doc.pasted': 'Pasted image',
  'dialog.open.title': 'Open a pixel art image',
  'dialog.open.filter': 'Images (PNG, JPEG, WebP)',
  'dialog.save.title': 'Save the cleaned PNG',
  'dialog.save.filter': 'PNG image',
  'dialog.palette.title': 'Export the palette',
  'dialog.palette.filter': 'Palette (.{ext})',
  'dialog.openFirst': 'Open an image to clean first.',
  'dialog.discard.message': 'The changes to “{name}” have not been saved.',
  'dialog.discard.save': 'Save',
  'dialog.discard.dontSave': 'Don’t Save',
  'dialog.discard.cancel': 'Cancel',
  'error.read': 'Cannot read “{name}”.',
  'error.encode': 'Cannot encode the PNG.',
  'error.write': 'Cannot save “{name}”.',
};

const PACKS: Readonly<Record<Language, Readonly<Record<MessageKey, string>>>> = { fr, en };

/**
 * The language to show for a preference: the language itself, or for `auto` the first language of the system
 * (`navigator.languages`, `fr-CA` giving `fr`) the app is translated in, else English. Same rule as the `'auto'` of
 * `<pc-editor>`, so that both always agree.
 */
export function resolveLanguage(
  preference: LanguagePreference,
  preferred: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language],
): Language {
  if (preference !== 'auto') return preference;
  for (const tag of preferred) {
    const base = String(tag).toLowerCase().replace('_', '-').split('-')[0];
    const match = LANGUAGES.find((language) => language === base);
    if (match) return match;
  }
  return FALLBACK_LANGUAGE;
}

export function isPreference(value: unknown): value is LanguagePreference {
  return value === 'auto' || value === 'fr' || value === 'en';
}

/** The remembered choice (`auto` the first time, or when the storage is unavailable or holds something else). */
export function readPreference(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): LanguagePreference {
  try {
    const value = storage?.getItem(PREFERENCE_STORAGE_KEY);
    return isPreference(value) ? value : 'auto';
  } catch {
    return 'auto';
  }
}

export function writePreference(
  preference: LanguagePreference,
  storage: Pick<Storage, 'setItem'> | undefined = safeStorage(),
): void {
  try {
    storage?.setItem(PREFERENCE_STORAGE_KEY, preference);
  } catch {
    // Storage full or disabled: the choice holds until the app closes.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/** The message of `key` in `language`, with its `{name}` placeholders replaced. */
export function translate(
  language: Language,
  key: MessageKey,
  params: Readonly<Record<string, string | number>> = {},
): string {
  return PACKS[language][key].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in params ? String(params[name]) : placeholder,
  );
}

let preference: LanguagePreference = 'auto';
let language: Language = resolveLanguage(preference);
const listeners = new Set<() => void>();

/** Loads the remembered choice: call once at start-up. */
export function initLanguage(): void {
  preference = readPreference();
  language = resolveLanguage(preference);
}

export function currentPreference(): LanguagePreference {
  return preference;
}

export function currentLanguage(): Language {
  return language;
}

/** The message of `key` in the current language. */
export function t(key: MessageKey, params?: Readonly<Record<string, string | number>>): string {
  return translate(language, key, params);
}

/**
 * Changes the choice, remembers it and tells the listeners (the editor, the menus, the title). With `auto`, call it
 * again when the system languages change (`languagechange`) to follow them.
 */
export function setPreference(next: LanguagePreference, { remember = true } = {}): void {
  preference = next;
  if (remember) writePreference(next);
  language = resolveLanguage(next);
  for (const listener of listeners) listener();
}

export function onLanguageChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
