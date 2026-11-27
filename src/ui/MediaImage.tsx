import { useMemo } from 'react';
import { Image, Text, useWindowDimensions } from 'react-native';
import { getEngine } from '../services/engine';
import { bytesToBase64, mimeTypeOf } from './base64';
import { common } from './theme';

const EM = 16;

function toPixels(value: unknown, units: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return units === 'em' ? value * EM : value;
}

/** An image stored with a Dictionary at import time. */
export function MediaImage({
  dictionaryId,
  path,
  width,
  height,
  sizeUnits,
  alt,
}: {
  dictionaryId: string;
  path: string;
  width?: unknown;
  height?: unknown;
  sizeUnits?: unknown;
  alt?: string;
}) {
  const { width: screenWidth } = useWindowDimensions();
  const uri = useMemo(() => {
    const bytes = getEngine().getMedia(dictionaryId, path);
    if (!bytes) return null;
    const mime = mimeTypeOf(path);
    // React Native's Image cannot draw SVG; those fall back to their alt text.
    if (mime === 'image/svg+xml') return null;
    return `data:${mime};base64,${bytesToBase64(bytes)}`;
  }, [dictionaryId, path]);

  if (!uri) return alt ? <Text style={common.muted}>[{alt}]</Text> : null;

  const maxWidth = screenWidth - 48;
  let w = toPixels(width, sizeUnits) ?? maxWidth;
  let h = toPixels(height, sizeUnits) ?? w * 0.75;
  if (w > maxWidth) {
    h = (h * maxWidth) / w;
    w = maxWidth;
  }
  return <Image source={{ uri }} style={{ width: w, height: h }} resizeMode="contain" accessibilityLabel={alt} />;
}
