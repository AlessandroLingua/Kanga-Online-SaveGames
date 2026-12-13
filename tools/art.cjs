const { PNG } = require('pngjs')
const fs = require('node:fs')
let seed = 10
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const rand = (n) => Math.floor(rnd() * n)
let w, h, img
function init(width, height) {
  w = width
  h = height
  img = new PNG({ width, height })
}
const rgb = (c) => (Array.isArray(c) ? c : [c >> 16, (c >> 8) & 255, c & 255])
const mix = (a, b, f) =>
  rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * Math.min(1, Math.max(0, f))))
function px(x, y, c, a = 1) {
  x = Math.round(x)
  y = Math.round(y)
  if (x < 0 || x >= w || y < 0 || y >= h) return
  const i = (w * y + x) * 4
  const col = a === 1 ? rgb(c) : mix([...img.data.slice(i, i + 3)], c, a)
  img.data.set([...col, 255], i)
}
function rect(x, y, width, height, c, a) {
  for (let i = 0; i < width; i++) for (let j = 0; j < height; j++) px(x + i, y + j, c, a)
}
function disc(x, y, r, c, a) {
  for (let i = -r; i <= r; i++)
    for (let j = -r; j <= r; j++) if (i * i + j * j <= r * r) px(x + i, y + j, c, a)
}
function pine(x, y, s, c) {
  rect(x, y - s, 1, s, c)
  for (let j = 2; j < s * 0.9; j++) {
    const r = Math.floor(j * 0.23 * (1 - (j % 5) / 12) + rnd())
    rect(x - r, y - s + j, r * 2 + 1, 1, c)
    if (r > 1) px(x - r, y - s + j + 1, c)
  }
}
function landscape() {
  init(560, 114)
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      const d = Math.hypot(x - 403, y - 44)
      const col = mix(0x302563, 0xb361d3, y / 69)
      px(x, y, mix(col, 0xffac89, 1.08 - d / 90))
    }
  for (let i = 0; i < 205; i++) {
    const x = rand(w),
      y = rand(61)
    if (i % 18 === 0) {
      rect(x - 1, y, 3, 1, 0xffdfff, 0.65)
      rect(x, y - 2, 1, 5, 0xffdfff, 0.65)
    }
    px(x, y, 0xffedff, rnd() * 0.8 + 0.2)
  }
  disc(403, 44, 28, 0xffc1a8, 0.2)
  disc(403, 44, 23, 0xffd992, 0.38)
  disc(403, 44, 20, 0xffecb5)
  for (let i = 0; i < 45; i++) {
    const x = rand(w),
      y = 22 + rand(39)
    for (let n = 0; n < 6; n++) rect(x + rand(27), y + rand(4), 4 + rand(22), 1, 0xffbfba, 0.4)
  }
  for (const [x, y] of [
    [359, 9],
    [526, 18],
    [302, 26],
  ]) {
    for (let i = 0; i < 22; i++) px(x - i, y + Math.floor(i * 0.55), 0xffecf7, i / 20)
  }
  const ridge = (points, col, rough = 3) => {
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1],
        [x1, y1] = points[i]
      for (let x = x0; x < x1; x++) {
        const y = y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) + rand(rough)
        rect(x, y, 1, h - y, col)
      }
    }
  }
  ridge(
    [
      [0, 40],
      [282, 59],
      [319, 39],
      [350, 65],
      [374, 51],
      [389, 58],
      [399, 62],
      [420, 53],
      [430, 57],
      [475, 31],
      [520, 60],
      [560, 46],
    ],
    0xa15ba9,
  )
  ridge(
    [
      [0, 54],
      [295, 52],
      [312, 61],
      [337, 42],
      [365, 67],
      [378, 61],
      [414, 72],
      [441, 54],
      [458, 61],
      [480, 43],
      [502, 59],
      [536, 36],
      [560, 55],
    ],
    0x774899,
  )
  ridge(
    [
      [0, 63],
      [283, 37],
      [345, 73],
      [383, 69],
      [396, 77],
      [436, 56],
      [450, 57],
      [473, 71],
      [502, 49],
      [560, 61],
    ],
    0x523888,
  )
  const wall = 0x392966
  for (let x = 387; x < 443; x++) {
    let j = (x - 387) % 14
    rect(
      x,
      69,
      1,
      j === 0 || j === 13 ? 15 : j === 1 || j === 12 ? 6 : j === 2 || j === 11 ? 4 : 3,
      wall,
    )
  }
  ridge(
    [
      [409, 81],
      [417, 64],
      [425, 60],
      [428, 52],
      [451, 52],
      [469, 77],
      [480, 84],
    ],
    wall,
  )
  function tower(x, y, b, t) {
    rect(x, y, b, t, wall)
    rect(x, y, 2, t, 0x684088)
    for (let i = 0; i < b + 3; i++) {
      const r = Math.floor(((b * 0.5 + 1) * i) / (b + 2))
      rect(x + Math.floor(b / 2) - r, y - b - 3 + i, r * 2 + 1, 1, 0x30235c)
    }
    for (let i = 3; i < t - 2; i += 5) rect(x + 2 + rand(b - 3), y + i, 1, 2, 0xffb787)
  }
  tower(427, 43, 5, 14)
  tower(432, 35, 7, 23)
  tower(440, 39, 7, 20)
  tower(447, 46, 5, 15)
  tower(437, 26, 5, 23)
  rect(439, 11, 1, 9, wall)
  rect(440, 11, 6, 3, 0xff7c92)
  rect(445, 12, 4, 2, 0xff8f87)
  for (let i = 0; i < 100; i++) {
    const x = 412 + rand(75)
    pine(x, 76 - rand(6), 6 + rand(9), wall)
  }
  for (let y = 80; y < h; y++)
    for (let x = 0; x < w; x++) {
      px(
        x,
        y,
        mix(mix(0x965bc0, 0x322359, (y - 80) / 32), 0xffad94, 1 - Math.abs(x - 402) / (8 + rand(30))),
      )
      if (rnd() < 0.08) rect(x - rand(9), y, 6, 1, 0xffc5b3, 0.42)
    }
  ridge(
    [
      [0, 42],
      [285, 64],
      [330, 81],
      [365, 92],
      [384, 103],
      [410, 115],
    ],
    0x372565,
  )
  ridge(
    [
      [414, 115],
      [442, 99],
      [502, 81],
      [527, 51],
      [560, 51],
    ],
    0x34255d,
  )
  for (let i = 0; i < 100; i++) {
    const x = 450 + rand(110)
    pine(x, 101 - (x - 450) * 0.25, 8 + rand(25), 0x312158)
  }
  const dark = 0x171632
  ridge(
    [
      [0, 59],
      [265, 69],
      [316, 88],
      [347, 80],
      [369, 79],
      [377, 84],
      [373 + 6, 91],
      [389, 107],
      [414, 119],
    ],
    dark,
  )
  for (let x = 245; x < 345; x += 3 + rand(6))
    pine(x, 89 + rand(7), 6 + rand(28) + (341 - x) * 0.3, dark)
  for (let i = 0; i < 40; i++) pine(271 + rand(46), 92, 18 + rand(50), dark)
  ridge(
    [
      [440, 114],
      [508, 91],
      [560, 72],
    ],
    dark,
  )
  for (let x = 489; x < 564; x += 3 + rand(7))
    pine(x, 104 - (x - 489) * 0.3, 14 + rand(29) + (x - 489) * 0.55, dark)
  for (let x = 333; x < 376; x++) {
    let y = Math.round(82 - (x - 333) * 0.08)
    rect(x, y, 1, 2 + rand(3), 0x4a2d68)
    rect(x, y, 1, 1, 0xd66a91)
    if (rnd() > 0.6) rect(x, y - rand(3), 1, 3, 0xff9199)
  }
  // Small traveller on the ledge
  const figure = [
    '       aaa   ',
    '      abbbb  ',
    '      bbbbb  ',
    '      bbcbb  ',
    '    dddddd   ',
    'dddddabbbba  ',
    '   dabbbbbb  ',
    '  d abbbb b  ',
    ' d  bbbbbb   ',
    '   abbbbbb   ',
    '    bb  bb   ',
    '    bb  bb   ',
    '   bbb  bbb  ',
  ]
  figure.forEach((s, y) =>
    [...s].forEach((v, x) => {
      if (v !== ' ') px(x + 351, y + 67, { a: 0x68458a, b: 0x151531, c: 0xffe6a5, d: 0xff667c }[v])
    }),
  )
  for (let i = 0; i < 66; i++) {
    const x = 277 + rand(276),
      y = 70 + rand(44)
    if (x < 349 || x > 487) px(x, y, 0xfba982, rnd())
  }
  fs.writeFileSync('assets/valley.png', PNG.sync.write(img))
}
landscape()
init(256, 256)
const pad = [
  '   ####    ####   ',
  '  ##############  ',
  '  ##############  ',
  ' ####+#######o### ',
  ' ###+++####o###o# ',
  ' ####+#######o### ',
  '##################',
  '######      ######',
  '#####        #####',
  '####          ####',
  ' ##            ## ',
]
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++) {
    const d = Math.hypot(Math.max(0, Math.abs(x - 127.5) - 71), Math.max(0, Math.abs(y - 127.5) - 71))
    if (d < 56) px(x, y, mix(0xb193ff, 0x6138de, y / 255))
  }
pad.forEach((s, j) =>
  [...s].forEach((v, i) => {
    if (v === '#') rect(20 + i * 12, 65 + j * 12, 12, 12, 0xffffff)
  }),
)
const png = PNG.sync.write(img)
fs.writeFileSync('assets/pad.png', png)
const header = Buffer.alloc(22)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(1, 4)
header.writeUInt16LE(1, 10)
header.writeUInt16LE(32, 12)
header.writeUInt32LE(png.length, 14)
header.writeUInt32LE(22, 18)
fs.writeFileSync('assets/icon.ico', Buffer.concat([header, png]))
