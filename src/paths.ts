/** Small helpers on the native paths the dialogs and the OS give (POSIX or Windows separators). */

const SEPARATORS = /[\\/]/;

/** The last component of `path`: `C:\art\sprite.png` → `sprite.png`. */
export function basename(path: string): string {
  const parts = path.split(SEPARATORS);
  return parts[parts.length - 1] || path;
}

/** Everything before the last component, without the trailing separator (`''` for a bare name). */
export function dirname(path: string): string {
  const index = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return index < 0 ? '' : path.slice(0, index);
}

/** `sprite.png` → `sprite`; a name without extension (or a dot file) is kept as is. */
export function stripExtension(name: string): string {
  const index = name.lastIndexOf('.');
  return index > 0 ? name.slice(0, index) : name;
}

/** Joins a directory and a file name with the separator the directory already uses. */
export function joinPath(dir: string, name: string): string {
  if (!dir) return name;
  const separator = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return dir.endsWith(separator) ? dir + name : dir + separator + name;
}

/** MIME type of an image file, from its extension (PixelClean opens PNG, JPEG and WebP). */
export function imageMimeType(path: string): string {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  return 'image/png';
}
