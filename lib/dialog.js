// lib/dialog.js — the app's own alert / confirmation dialogs (replaces React Native's
// default Alert everywhere). Rendered by <DialogHost /> in the root layout.
//
//   appAlert(title, message?, buttons?, options?)
//     Same arguments as Alert.alert, so it is a drop-in replacement:
//     buttons = [{ text, style: 'cancel' | 'destructive' | 'default', onPress }]
//     options = { type: 'success' | 'error' | 'warning' | 'info' | 'confirm' | 'danger',
//                 cancelable: boolean }
//     When no type is given it is worked out from the title and buttons.
//
//   appConfirm({ title, message, confirmText, cancelText, destructive, type }) → Promise<boolean>

let queue = [];
const listeners = new Set();
let nextId = 1;

const emit = () => listeners.forEach((fn) => fn(queue[0] || null));

export function subscribeDialogs(fn) {
  listeners.add(fn);
  fn(queue[0] || null);
  return () => listeners.delete(fn);
}

const ERROR_RE = /(error|could not|couldn't|failed|denied|not allowed|invalid|unable|problem|wrong)/i;
const SUCCESS_RE = /(success|🎉|done|published|saved|created|sent|registered|updated|joined|approved|posted|added|welcome|changed)/i;
const WARNING_RE = /(warning|missing|required|please|add a|choose|select|enter|check|limit|too )/i;

function inferType(title, buttons) {
  if (buttons.some((b) => b.style === 'destructive')) return 'danger';
  if (buttons.length > 1) return 'confirm';
  const t = String(title || '');
  if (ERROR_RE.test(t)) return 'error';
  if (SUCCESS_RE.test(t)) return 'success';
  if (WARNING_RE.test(t)) return 'warning';
  return 'info';
}

export function appAlert(title, message, buttons, options = {}) {
  const list = Array.isArray(buttons) && buttons.length ? buttons : [{ text: 'OK' }];
  const hasCancel = list.some((b) => b.style === 'cancel');
  queue.push({
    id: nextId++,
    title: title || '',
    message: message || '',
    buttons: list.map((b) => ({ text: b.text || 'OK', style: b.style || 'default', onPress: b.onPress })),
    type: options.type || inferType(title, list),
    // Tapping outside / Android back: allowed when there is a Cancel button or only one button.
    cancelable: options.cancelable ?? (hasCancel || list.length === 1),
  });
  emit();
}

export function appConfirm({ title, message, confirmText = 'Confirm', cancelText = 'Cancel', destructive = false, type } = {}) {
  return new Promise((resolve) => {
    appAlert(title, message, [
      { text: cancelText, style: 'cancel', onPress: () => resolve(false) },
      { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { type: type || (destructive ? 'danger' : 'confirm') });
  });
}

// Called by the host when a button is pressed (index) or the dialog is dismissed (-1).
export function resolveDialog(id, index) {
  const current = queue[0];
  if (!current || current.id !== id) return;
  queue = queue.slice(1);
  emit();
  let button = index >= 0 ? current.buttons[index] : current.buttons.find((b) => b.style === 'cancel');
  if (!button && index < 0 && current.buttons.length === 1) button = current.buttons[0];
  if (button?.onPress) {
    // Run after the dialog has started closing, so a follow-up dialog can open cleanly.
    setTimeout(() => {
      try {
        const r = button.onPress();
        if (r && typeof r.catch === 'function') r.catch((e) => console.error('Dialog action failed:', e));
      } catch (e) {
        console.error('Dialog action failed:', e);
      }
    }, 0);
  }
}
