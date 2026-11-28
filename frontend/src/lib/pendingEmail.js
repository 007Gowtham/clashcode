// Remembers which email is waiting for a code between the auth pages, without putting it in the URL.
const KEY = 'clashcode.pendingEmail';

export function savePendingEmail(email) {
  try {
    sessionStorage.setItem(KEY, email);
  } catch {
    /* storage unavailable: the page asks for the email instead */
  }
}

export function readPendingEmail() {
  try {
    return sessionStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
}

export function clearPendingEmail() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
