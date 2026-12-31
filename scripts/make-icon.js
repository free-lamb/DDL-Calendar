'use strict';
// Draws the app icon and the 31 date-numbered tray icons on a <canvas>, then writes PNG + ICO files.
// Run with: npm run icon   (i.e. `electron scripts/make-icon.js`)
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'assets');

// Runs inside the page. Each size is drawn natively so small icons stay crisp.
function pageDraw(kind, size, day) {
  const FONT = '"SF Pro Display", "Segoe UI Variable Display", "Segoe UI", "Microsoft YaHei UI", sans-serif';
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const s = size;
  if (kind === 'app') {
    const m = s * 0.06;
    const w = s - 2 * m;
    g.shadowColor = 'rgba(0,0,0,0.25)';
    g.shadowBlur = s * 0.03;
    g.shadowOffsetY = s * 0.012;
    const grad = g.createLinearGradient(0, m, 0, m + w);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#eeeef0');
    g.fillStyle = grad;
    g.beginPath();
    g.roundRect(m, m, w, w, w * 0.23);
    g.fill();
    g.shadowColor = 'transparent';
    g.textAlign = 'center';
    g.fillStyle = '#ff3b30';
    g.font = `600 ${s * 0.15}px ${FONT}`;
    g.textBaseline = 'alphabetic';
    g.fillText('日历', s / 2, m + w * 0.3);
    g.fillStyle = '#1d1d1f';
    g.font = `300 ${s * 0.46}px ${FONT}`;
    g.fillText('17', s / 2, m + w * 0.86);
  } else {
    const m = Math.max(0.5, s * 0.03);
    const w = s - 2 * m;
    const r = w * 0.2;
    g.save();
    g.beginPath();
    g.roundRect(m, m, w, w, r);
    g.clip();
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    const band = Math.round(s * 0.28);
    g.fillStyle = '#ff3b30';
    g.fillRect(0, 0, s, band);
    g.restore();
    g.strokeStyle = 'rgba(0,0,0,0.28)';
    g.lineWidth = Math.max(1, s / 32);
    g.beginPath();
    g.roundRect(m + g.lineWidth / 2, m + g.lineWidth / 2, w - g.lineWidth, w - g.lineWidth, r);
    g.stroke();
    const text = String(day);
    let fs = s * (text.length > 1 ? 0.6 : 0.66);
    g.font = `700 ${fs}px ${FONT}`;
    while (g.measureText(text).width > w * 0.9 && fs > 6) g.font = `700 ${(fs -= 0.5)}px ${FONT}`;
    g.fillStyle = '#1d1d1f';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, s / 2, band + (s - band) / 2 + s * 0.03);
  }
  return c.toDataURL('image/png');
}

function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, buf }, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(buf.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += buf.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.buf)]);
}

app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    await win.loadURL('data:text/html;charset=utf-8,<html><body></body></html>');
    const draw = async (kind, size, day) => {
      const url = await win.webContents.executeJavaScript(`(${pageDraw.toString()})(${JSON.stringify(kind)}, ${size}, ${day || 0})`);
      return { size, buf: Buffer.from(url.split(',')[1], 'base64') };
    };

    fs.mkdirSync(path.join(OUT, 'tray'), { recursive: true });
    const appSizes = [];
    for (const size of [16, 24, 32, 48, 64, 128, 256]) appSizes.push(await draw('app', size));
    fs.writeFileSync(path.join(OUT, 'icon.ico'), ico(appSizes));
    fs.writeFileSync(path.join(OUT, 'icon.png'), appSizes[appSizes.length - 1].buf);

    for (let day = 1; day <= 31; day++) {
      const list = [];
      for (const size of [16, 20, 24, 32, 40, 48, 64]) list.push(await draw('tray', size, day));
      fs.writeFileSync(path.join(OUT, 'tray', `${day}.ico`), ico(list));
    }
    console.log('icons written to', OUT);
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  }
  app.quit();
});
