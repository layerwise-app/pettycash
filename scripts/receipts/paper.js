// Prints a receipt flat on a canvas, the way its shop would. The result is
// only ink and paper: `photo.js` adds folds, light, and the table under it.

const money = (cents) =>
  `${Math.floor(cents / 100).toLocaleString('en-US')}.${String(cents % 100).padStart(2, '0')}`;
const cents = (text) => Number(text.replace('.', ''));
const months = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');

export function random(seed) {
  let a = seed * 0x9e3779b1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function printPaper(paper, seed) {
  const rand = random(seed + 11);
  const style = {
    till: { w: 620, pad: 44, font: 'Share Tech Mono', size: 31, ink: '#23262b', bg: '#fbfbf8' },
    slip: { w: 600, pad: 46, font: 'Courier Prime', size: 30, ink: '#2b2a3a', bg: '#f7f3e6' },
    dots: { w: 860, pad: 92, font: 'VT323', size: 42, ink: '#2d3138', bg: '#fcfcfa' },
    form: { w: 880, pad: 60, font: 'Courier Prime', size: 31, ink: '#20222c', bg: '#fdfdfb' }
  }[paper.print];
  const { w, pad, size } = style;
  const row = Math.round(size * 1.34);
  const subtotal = paper.items.reduce((s, [n, , each]) => s + n * cents(each), 0);
  const total = subtotal + paper.extras.reduce((s, [, amount]) => s + cents(amount), 0);
  const [y, m, d] = paper.date.split('-').map(Number);
  const date =
    paper.print === 'till' || paper.print === 'dots'
      ? `${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}/${y}`
      : `${months[m - 1]} ${d}, ${y}`;
  const number = String(1000 + Math.floor(rand() * 8999));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = 2400;
  const c = canvas.getContext('2d');
  c.fillStyle = style.bg;
  c.fillRect(0, 0, w, 2400);
  c.fillStyle = style.ink;
  c.textBaseline = 'alphabetic';
  let at = pad + size;
  const type = (px = size, bold = false) =>
    (c.font = `${bold ? '700 ' : ''}${px}px "${style.font}"`);
  const left = (text, x = pad) => c.fillText(text, x, at);
  const right = (text, x = w - pad) => c.fillText(text, x - c.measureText(text).width, at);
  const middle = (text) => c.fillText(text, (w - c.measureText(text).width) / 2, at);
  const rule = (dash) => {
    c.save();
    c.strokeStyle = style.ink;
    c.lineWidth = 2;
    c.setLineDash(dash);
    c.beginPath();
    c.moveTo(pad, at - size * 0.3);
    c.lineTo(w - pad, at - size * 0.3);
    c.stroke();
    c.restore();
    at += row;
  };
  const fit = (text, px, max) => {
    let s = px;
    do type(s--, true);
    while (c.measureText(text).width > max);
  };

  // Head
  at += 14;
  if (paper.print === 'form') {
    c.fillStyle = '#26335e';
    fit(paper.shop, 58, w - pad * 2);
    left(paper.shop);
    at += row;
    type(26);
    for (const line of paper.lines) {
      left(line);
      at += 34;
    }
    c.fillStyle = '#26335e';
    type(24);
    c.fillText('GUEST RECEIPT'.replace('GUEST', paper.shop.includes('Display') ? 'SALES' : 'GUEST'), w - pad - 200, pad + 110);
    c.fillStyle = '#a8323a';
    type(36, true);
    c.fillText(number, w - pad - 200, pad + 152);
    c.fillStyle = style.ink;
    at += 20;
    type();
    left(`${date}   ${paper.time}`);
    at += row;
  } else {
    fit(paper.shop.toUpperCase(), paper.print === 'dots' ? 72 : 50, w - pad * 2);
    middle(paper.shop.toUpperCase());
    at += row;
    type(size - 2);
    for (const line of paper.lines) {
      middle(line);
      at += row * 0.92;
    }
    at += row * 0.5;
    type();
    left(date);
    right(paper.time);
    at += row;
    left(paper.print === 'slip' ? `CHECK ${number}` : `TICKET ${number}`);
    right(paper.print === 'slip' ? 'TABLE 7' : `REG ${1 + Math.floor(rand() * 4)}`);
    at += row * 1.1;
  }

  // Items
  rule(paper.print === 'form' ? [] : [10, 8]);
  type();
  for (const [count, what, each] of paper.items) {
    const sum = money(count * cents(each));
    if (paper.print === 'dots' || paper.print === 'form') {
      left(String(count).padStart(3));
      left(what, pad + (paper.print === 'form' ? 78 : 92));
      right(each, w - pad - 170);
      right(sum);
      at += row * 1.12;
    } else {
      left(what);
      right(sum);
      at += row;
      if (count > 1) {
        type(size - 4);
        left(`   ${count} @ ${each}`);
        at += row;
        type();
      }
    }
  }
  at += row * 0.2;
  rule(paper.print === 'form' ? [] : [10, 8]);
  if (paper.extras.length) {
    const tip = paper.extras.find(([label]) => label === 'Tip');
    left('SUBTOTAL');
    right(money(subtotal));
    at += row;
    for (const [label, amount] of paper.extras) {
      if (label === 'Tip') continue;
      left(label.toUpperCase());
      right(amount);
      at += row;
    }
    if (tip) {
      left('TIP');
      right(tip[1]);
      at += row;
    }
  }
  at += row * 0.35;
  type(Math.round(size * 1.55), true);
  left('TOTAL');
  right(`${paper.currency === 'CAD' ? 'CA$' : '$'}${money(total)}`);
  at += row * 1.5;
  type();
  left(paper.pay);
  right(paper.pay === 'CASH' ? 'PAID' : 'APPROVED');
  at += row * 1.5;
  type(size - 3);
  middle(paper.foot);
  at += row * 1.3;

  if (paper.print === 'till') {
    // A made-up bar pattern. It encodes nothing.
    let x = pad + 60;
    while (x < w - pad - 60) {
      const bar = 2 + Math.floor(rand() * 5);
      c.fillRect(x, at - 20, bar, 74);
      x += bar + 2 + Math.floor(rand() * 6);
    }
    at += 90;
  }
  const h = Math.round(at + pad);

  // Paper stock: sprocket holes, rules on a form.
  if (paper.print === 'dots') {
    c.strokeStyle = 'rgba(90,100,110,.35)';
    c.lineWidth = 1.5;
    c.setLineDash([5, 5]);
    for (const x of [58, w - 58]) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, h);
      c.stroke();
    }
    c.setLineDash([]);
    c.fillStyle = 'rgba(120,190,150,.13)';
    for (let k = 0; k * 84 < h; k += 2) c.fillRect(58, k * 84, w - 116, 84);
    c.fillStyle = '#000';
    c.globalCompositeOperation = 'destination-out';
    for (let k = 30; k < h; k += 62)
      for (const x of [29, w - 29]) {
        c.beginPath();
        c.arc(x, k, 10, 0, 7);
        c.fill();
      }
    c.globalCompositeOperation = 'source-over';
  }

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const o = out.getContext('2d');
  o.drawImage(canvas, 0, 0);

  // Tired ink: weak rows, dry columns, and specks, but never on the total.
  const image = o.getImageData(0, 0, w, h);
  const px = image.data;
  const base = [1, 3, 5].map((i) => parseInt(style.bg.slice(i, i + 2), 16));
  const weak = 0.1 + rand() * 0.24;
  const side = rand() < 0.5;
  const columns = Array.from({ length: w }, (_, x) => {
    const wave = Math.sin(x * 0.021 + seed) * 0.5 + 0.5;
    return wave * weak + (rand() < 0.02 ? 0.35 : 0);
  });
  for (let yy = 0; yy < h; yy++) {
    const line = (Math.sin(yy * 0.011 + seed * 2) * 0.5 + 0.5) * weak + (rand() < 0.012 ? 0.3 : 0);
    for (let x = 0; x < w; x++) {
      const i = (yy * w + x) * 4;
      if (px[i + 3] < 40) continue;
      const edge = side ? x / w : 1 - x / w;
      const fade = Math.min(0.6, columns[x] * 0.7 + line * 0.8 + edge * weak * 0.7 + rand() * 0.12);
      for (let k = 0; k < 3; k++) px[i + k] += (base[k] - px[i + k]) * fade;
    }
  }
  o.putImageData(image, 0, 0);
  return out;
}
