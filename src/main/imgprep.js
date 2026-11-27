// Getting a chart picture ready to be read.
// Tesseract reads dark letters on a light page best. Trading charts are often the other way
// round (white "TOB" on a black chart), so we turn such pictures around before reading them.

// average brightness of a sample of the picture (0 = black, 255 = white); bgra = raw pixels
function brightness(bgra, step) {
  const s = Math.max(4, (step || 97) * 4); // skip a prime number of pixels: no stripes
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 2 < bgra.length; i += s) {
    sum += (bgra[i] * 29 + bgra[i + 1] * 150 + bgra[i + 2] * 77) >> 8; // b, g, r
    n++;
  }
  return n ? sum / n : 255;
}

function isDark(bgra) {
  return brightness(bgra) < 110;
}

// turn the colours around, keeping the alpha channel
function invert(bgra) {
  for (let i = 0; i + 3 < bgra.length; i += 4) {
    bgra[i] = 255 - bgra[i];
    bgra[i + 1] = 255 - bgra[i + 1];
    bgra[i + 2] = 255 - bgra[i + 2];
  }
  return bgra;
}

module.exports = { brightness, isDark, invert };
