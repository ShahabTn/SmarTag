// node test/imgprep.test.js — dark charts are turned around before they are read
const assert = require('assert');
const { brightness, isDark, invert } = require('../src/main/imgprep');

const fill = (n, b, g, r) => {
  const buf = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) buf.set([b, g, r, 255], i * 4);
  return buf;
};

const dark = fill(5000, 18, 18, 20);
const light = fill(5000, 245, 245, 245);
assert.ok(brightness(dark) < 30);
assert.ok(brightness(light) > 230);
assert.ok(isDark(dark));
assert.ok(!isDark(light));

// a dark chart with some white labels is still dark
const mixed = Buffer.concat([fill(4500, 16, 16, 16), fill(500, 255, 255, 255)]);
assert.ok(isDark(mixed), 'a few white labels do not make the chart light');

// a white TradingView screenshot with black candles stays as it is
const mixedLight = Buffer.concat([fill(4500, 250, 250, 250), fill(500, 10, 10, 10)]);
assert.ok(!isDark(mixedLight));

// turning around twice gives the picture back, and alpha is kept
const one = fill(10, 20, 40, 60);
const copy = Buffer.from(one);
invert(invert(one));
assert.deepStrictEqual(one, copy);
invert(one);
assert.strictEqual(one[0], 235);
assert.strictEqual(one[3], 255, 'alpha kept');
console.log('image preparation tests passed');
