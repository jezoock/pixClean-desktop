import type { ProcessResult } from 'pixelclean';
import { encodePngIndexed, encodePngRgba } from 'pixelclean/engine';

/**
 * The PNG settings of the "Export" panel of `<pc-editor>` (`<pc-export-settings>`), followed through its
 * `pcExportSettingsChange` event. The defaults are those of the panel (`DEFAULT_EXPORT_SETTINGS`).
 */
export interface PngExportSettings {
  /** Integer nearest-neighbour upscale, 1 to 32. */
  scale: number;
  /** `indexed` (colour type 3, palette + tRNS) or `rgba` (colour type 6). */
  png: 'indexed' | 'rgba';
}

export const DEFAULT_PNG_EXPORT: Readonly<PngExportSettings> = Object.freeze({ scale: 1, png: 'indexed' });

const SCALE_MIN = 1;
const SCALE_MAX = 32;

/**
 * Detail of `pcExportSettingsChange` (`ExportSettingsDetail` of the panel). Since pixelclean 2.1.0 it has no
 * `paletteFormat`: the palette files are exported from the Palette panel (`pcExport` of `<pc-palette>`).
 */
export interface ExportSettingsDetail {
  scale: number;
  png: string;
}

/** The settings a `pcExportSettingsChange` detail describes, normalized. */
export function pngSettingsFrom(detail: Partial<ExportSettingsDetail> | null | undefined): PngExportSettings {
  return {
    scale: normalizeScale(detail?.scale),
    png: detail?.png === 'rgba' ? 'rgba' : 'indexed',
  };
}

export function normalizeScale(value: unknown): number {
  const scale = Math.round(Number(value));
  if (!Number.isFinite(scale)) return DEFAULT_PNG_EXPORT.scale;
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, scale));
}

/**
 * The PNG bytes of an engine result, as the "Export" panel builds them: indexed on the result palette at grid resolution
 * (transparent cells included), or the rendered RGBA image, upscaled by `scale`. A palette an indexed PNG cannot hold
 * (more than 256 entries with the transparent one) falls back to RGBA.
 */
export function encodeResultPng(result: ProcessResult, settings: PngExportSettings): Uint8Array {
  const scale = normalizeScale(settings.scale);
  if (settings.png === 'indexed') {
    try {
      return encodePngIndexed(
        result.gridWidth,
        result.gridHeight,
        result.indices,
        result.palette.map((entry) => entry.rgb),
        { scale },
      );
    } catch {
      // Too many colours for a PLTE chunk: RGBA below.
    }
  }
  return encodePngRgba(result.image, { scale });
}

/** The `@<n>x` suffix the panel gives to an upscaled PNG. */
export function scaleSuffix(settings: PngExportSettings): string {
  const scale = normalizeScale(settings.scale);
  return scale > 1 ? `@${scale}x` : '';
}
