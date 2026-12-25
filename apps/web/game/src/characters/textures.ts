// Turns the SVG art into textures. Each file is drawn once, at the size it is shown, and the
// texture is reused; the paths are never rebuilt as scene graphics.

import { Texture } from 'pixi.js';

// Vite fingerprints the files and resolves their served paths at build time.
const urls = import.meta.glob<string>('./art/**/*.svg', { eager: true, query: '?url', import: 'default' });

/** Served URL of an art file named as in the art manifest, or `undefined` when it is not shipped. */
export function artUrl(file: string): string | undefined {
  return urls[`./art/${file}`];
}

/**
 * Loads an SVG as an image element and rasterises it once into a texture of the given pixel
 * size. A same-origin image element is all this needs from the page's content security policy;
 * fetching the file into a blob URL or decoding it in a worker would need more.
 */
export async function loadArtTexture(url: string, width: number, height: number): Promise<Texture> {
  const image = new Image();

  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('The figure could not be loaded'));
    image.src = url;
  });

  const canvas = document.createElement('canvas');

  canvas.width = width;
  canvas.height = height;

  // The art is traced: about two thousand paths a figure. On a canvas that the browser draws
  // with the GPU those paths are rasterised in the GPU process, which a software or weak GPU
  // takes up to a second a figure to do, with every page of the browser waiting behind it.
  // `willReadFrequently` keeps this canvas in main memory, so the figure is rasterised once on
  // the CPU, at the small size it is shown, and only its pixels are uploaded.
  const context = canvas.getContext('2d', { willReadFrequently: true });

  if (!context) {
    throw new Error('No 2D canvas to draw the figure on');
  }

  context.drawImage(image, 0, 0, width, height);

  return Texture.from(canvas);
}
