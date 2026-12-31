'use strict';

const FULL = { width: 360, height: 640, minWidth: 300, minHeight: 320 };
const COMPACT = { width: 320, height: 178, minWidth: 260, minHeight: 124 };

function boundsKey(collapsed) {
  return collapsed ? 'compactBounds' : 'bounds';
}

// Work areas and BrowserWindow bounds are both in device-independent pixels.
function fitBounds(b, area, collapsed) {
  const size = collapsed ? COMPACT : FULL;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, Math.round(v)));
  const width = clamp(b.width, size.minWidth, area.width);
  const height = clamp(b.height, size.minHeight, area.height);
  return {
    x: clamp(b.x, area.x, area.x + area.width - width),
    y: clamp(b.y, area.y, area.y + area.height - height),
    width, height,
  };
}

function matchingArea(bounds, screen) {
  let area = null;
  let best = 0;
  for (const { workArea: a } of screen.getAllDisplays()) {
    const w = Math.min(a.x + a.width, bounds.x + bounds.width) - Math.max(a.x, bounds.x);
    const h = Math.min(a.y + a.height, bounds.y + bounds.height) - Math.max(a.y, bounds.y);
    if (w > 0 && h > 0 && w * h > best) {
      area = a;
      best = w * h;
    }
  }
  return area;
}

function restoreBounds(settings, screen) {
  const { collapsed } = settings;
  const saved = settings[boundsKey(collapsed)];
  const size = collapsed ? COMPACT : FULL;
  const anchor = saved || settings[boundsKey(!collapsed)];
  const area = anchor && matchingArea(anchor, screen);
  if (area && saved) return fitBounds(saved, area, collapsed);
  if (area) {
    // On the first switch, stay on the same monitor and align to the nearer edge.
    const right = anchor.x + anchor.width / 2 > area.x + area.width / 2;
    const x = right ? anchor.x + anchor.width - size.width : anchor.x;
    return fitBounds({ x, y: anchor.y, width: size.width, height: size.height }, area, collapsed);
  }

  // Keep a custom size when a previous monitor is no longer connected.
  const primary = screen.getPrimaryDisplay().workArea;
  const width = saved ? saved.width : size.width;
  const height = saved ? saved.height : Math.min(size.height, primary.height - 80);
  const x = primary.x + primary.width - width - 36;
  return fitBounds({ x, y: primary.y + 36, width, height }, primary, collapsed);
}

module.exports = { boundsKey, fitBounds, restoreBounds };
