/**
 * Save/load persistence backed by localStorage.
 * Two keys: the world save and the user settings.
 */
const STORAGE_KEY = 'project-red-dawn:save:v1';
const SETTINGS_KEY = 'project-red-dawn:settings:v1';
const SAVE_VERSION = 3;

export class SaveManager {
  save(data) {
    try {
      const payload = { version: SAVE_VERSION, savedAt: Date.now(), ...data };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  load() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  has() {
    return this.load() !== null;
  }

  clear() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage can be unavailable in private browsing; nothing to clear.
    }
  }

  saveSettings(settings) {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      return true;
    } catch {
      return false;
    }
  }

  loadSettings() {
    try {
      const raw = window.localStorage.getItem(SETTINGS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }
}
