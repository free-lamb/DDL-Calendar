'use strict';
// Win32 helpers that make the widget behave like a desktop gadget:
// owned by the shell's Progman window (so "Show desktop" / Win+D leaves it visible)
// and pushed to the bottom of the z-order so it never covers other windows.

const GWLP_HWNDPARENT = -8;
const HWND_BOTTOM = 1;
const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOACTIVATE = 0x0010;

let api;

function load() {
  if (api !== undefined) return api;
  api = null;
  if (process.platform !== 'win32') return api;
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    api = {
      FindWindowW: user32.func('intptr_t __stdcall FindWindowW(const char16_t *cls, const char16_t *name)'),
      SetWindowLongPtrW: user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)'),
      GetWindowLongPtrW: user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)'),
      SetWindowPos: user32.func('int __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)'),
      RegisterWindowMessageW: user32.func('uint32_t __stdcall RegisterWindowMessageW(const char16_t *name)'),
    };
  } catch (err) {
    console.warn('[win32] native helpers unavailable:', err.message);
  }
  return api;
}

function hwndOf(win) {
  const buf = win.getNativeWindowHandle();
  return Number(buf.length >= 8 ? buf.readBigUInt64LE(0) : buf.readUInt32LE(0));
}

function sendToBottom(win) {
  const w = load();
  if (!w || !win || win.isDestroyed()) return;
  w.SetWindowPos(hwndOf(win), HWND_BOTTOM, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);
}

function attachToDesktop(win) {
  const w = load();
  if (!w || !win || win.isDestroyed()) return false;
  const progman = Number(w.FindWindowW('Progman', null));
  if (!progman) return false;
  const hwnd = hwndOf(win);
  if (Number(w.GetWindowLongPtrW(hwnd, GWLP_HWNDPARENT)) !== progman) w.SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, progman);
  sendToBottom(win);
  return true;
}

function detachFromDesktop(win) {
  const w = load();
  if (!w || !win || win.isDestroyed()) return;
  const hwnd = hwndOf(win);
  if (Number(w.GetWindowLongPtrW(hwnd, GWLP_HWNDPARENT)) !== 0) w.SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, 0);
}

// Broadcast by Explorer when it (re)starts — the old Progman owner is gone by then.
function taskbarCreatedMessage() {
  const w = load();
  return w ? w.RegisterWindowMessageW('TaskbarCreated') : 0;
}

module.exports = { sendToBottom, attachToDesktop, detachFromDesktop, taskbarCreatedMessage };
