// Pixel positions of the stars on the 204 x 80 canvas, in the order they light up.
export const STARS = [
  [15, 14],
  [43, 23],
  [66, 10],
  [91, 17],
  [118, 9],
  [132, 25],
  [173, 13],
  [194, 7],
];

// Each completed exercise lights a star over the mountain trail.
export function landscape(canvas: HTMLCanvasElement, count: number) {
  const w = 204,
    ctx = canvas.getContext('2d');
  if (!ctx) return;
  const context = ctx;
  function rect(x: number, y: number, a: number, b: number, c: string | CanvasGradient) {
    context.fillStyle = c;
    context.fillRect(Math.floor(x), Math.floor(y), a, b);
  }
  function grad(y: number, e: number, colors: string[]) {
    const f = context.createLinearGradient(0, y, 0, e);
    colors.forEach((c, i) => f.addColorStop(i / (colors.length - 1), c));
    rect(0, y, w, e - y, f);
  }
  let seed = 609;
  function rnd() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  grad(0, 58, ['#101737', '#21265b', '#50438c', '#ad679c', '#ffad8b']);
  for (let i = 0; i < 155; i++)
    rect(rnd() * w, rnd() * 41, 1, 1, 'rgba(195,225,255,' + (rnd() * 0.59 + 0.2) + ')');
  for (let i = 0; i < 52; i++) {
    let x = rnd() * w,
      y = rnd() * 16 + 22;
    rect(x, y, Math.ceil(rnd() * 22), 1, i % 3 ? '#dda1db29' : '#8c86dc45');
  }
  // Moon with a pixel edge
  for (let y = -10; y <= 10; y++)
    for (let x = -10; x <= 10; x++) {
      const d = x * x + y * y;
      if (d < 98)
        rect(
          151 + x,
          19 + y,
          1,
          1,
          d > 82
            ? '#99ece9'
            : (x + 3) ** 2 + (y - 2) ** 2 < 12 || (x - 3) ** 2 + (y + 5) ** 2 < 6
              ? '#c2f6ec'
              : '#e5fff2',
        );
    }
  for (const [i, [x, y]] of STARS.entries()) {
    const c = i < count ? '#8bffdf' : '#8e9aca';
    rect(x - 1, y, 3, 1, c);
    rect(x, y - 2, 1, 5, c);
    rect(x, y, 1, 1, 'white');
  }
  const ridge = (pts: number[][], color: string, lit?: string) => {
    for (let j = 1; j < pts.length; j++) {
      const [x0, y0] = pts[j - 1],
        [x1, y1] = pts[j];
      let noise = 0;
      for (let x = x0; x < x1; x++) {
        noise = noise * 0.8 + (rnd() - 0.5) * 2;
        const y = Math.round(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) + noise);
        rect(x, y, 1, 80 - y, color);
        if (y1 > y0 && lit) rect(x, y, 1, Math.floor(rnd() * 5 + Math.min(x - x0, (x1 - x) * 0.6)), lit);
      }
    }
  };
  ridge(
    [
      [0, 37],
      [16, 23],
      [32, 41],
      [54, 26],
      [80, 48],
      [94, 36],
      [109, 44],
      [124, 32],
      [145, 47],
      [179, 25],
      [204, 36],
    ],
    '#474283',
    '#8567a7',
  );
  ridge(
    [
      [0, 32],
      [14, 45],
      [28, 34],
      [45, 49],
      [72, 21],
      [88, 39],
      [94, 35],
      [114, 52],
      [133, 41],
      [151, 51],
      [181, 33],
      [204, 46],
    ],
    '#292e63',
    '#5b529c',
  );
  for (let x = 61; x <= 85; x++) {
    let y = 21 + Math.abs(x - 72) * 1.12;
    rect(
      x,
      y,
      1,
      Math.max(1, Math.floor((10 - Math.abs(x - 72)) * 0.55 + rnd() * 3)),
      x < 72 ? '#8f88d0' : '#e8b8d5',
    );
  }
  ridge(
    [
      [0, 40],
      [19, 49],
      [52, 42],
      [95, 56],
      [122, 49],
      [137, 54],
      [167, 42],
      [195, 48],
      [204, 37],
    ],
    '#17244c',
    '#303968',
  );
  grad(54, 80, ['#a681c2', '#575392', '#272f5d']);
  for (let i = 0; i < 210; i++)
    rect(rnd() * w, 54 + rnd() * 26, Math.ceil(rnd() * 8), 1, i % 2 ? '#f8a9cb5c' : '#2e397a80');
  for (let i = 0; i < 40; i++)
    rect(151 + rnd() * 18 - 13, 54 + rnd() * 19, Math.ceil(rnd() * 10), 1, '#ffdebcaa');
  function tree(x: number, y: number, s: number, c: string) {
    rect(x, y - s, 1, s, c);
    for (let i = 2; i < s * 0.9; i++) {
      let f = Math.floor((i % Math.ceil(s / 5)) * 0.45 + i * 0.115);
      rect(x - f, y - s + i, 2 * f + 1, 1, c);
    }
  }
  for (let x = 0; x < w; x += 2) if (x < 115 || x > 161) tree(x, 56, Math.floor(4 + rnd() * 9), '#152147');
  ridge(
    [
      [0, 41],
      [42, 61],
      [60, 59],
      [94, 70],
      [121, 67],
      [154, 80],
      [204, 58],
    ],
    '#101d39',
  );
  for (let x = 0; x < 90; x += 4)
    tree(x, 60 + x * 0.13, Math.floor(10 + rnd() * 26 * (1 - x / 90)), '#101d39');
  ridge(
    [
      [0, 59],
      [23, 64],
      [56, 66],
      [88, 74],
      [115, 68],
      [147, 72],
      [175, 65],
      [204, 51],
    ],
    '#09132a',
  );
  for (const [x, y, s] of [
    [3, 68, 54],
    [16, 66, 34],
    [25, 71, 47],
    [39, 69, 28],
    [46, 70, 19],
    [58, 69, 24],
    [172, 71, 24],
    [183, 67, 39],
    [192, 65, 33],
    [201, 65, 53],
  ])
    tree(x, y, s, '#09132a');
  for (let i = 0; i < 65; i++) rect(rnd() * 204, rnd() * 10 + 70, 2, 1, '#1b3450');
  // Tent, campfire and trail flag
  for (let y = 0; y < 13; y++) {
    rect(115 - y * 0.8, 55 + y, 15 + Math.ceil(y * 1.6), 1, '#16ae9d');
    rect(115 - y * 0.8, 55 + y, 1 + Math.ceil(y * 1.5), 1, '#92ffcf');
    rect(115 - y * 0.5, 57 + y, Math.ceil(y * 0.9), 1, '#143347');
  }
  rect(113, 54, 18, 1, '#b2ffe3');
  rect(97, 67, 9, 2, '#9b5b4a');
  rect(99, 62, 5, 5, '#ff8947');
  rect(101, 59, 2, 6, '#ffad4f');
  rect(100, 64, 3, 4, '#ffe69b');
  if (count === 8) {
    rect(72, 10, 1, 12, 'white');
    rect(73, 10, 9, 5, '#64f5c2');
  }
}
