import fs from 'node:fs';
import path from 'node:path';

export interface PersistedRuntimeSecrets {
  SESSION_SECRET?: string;
  CLINICAL_ENCRYPTION_KEY?: string;
  DB_HOST?: string;
  DB_PORT?: string;
  DB_NAME?: string;
  DB_USER?: string;
  DB_PASSWORD?: string;
  APP_URL?: string;
  GOOGLE_SEARCH_CONSOLE_VERIFICATION?: string;
  updatedAt?: string;
}

export function resolveStorageBaseDir(): string {
  const chosen = process.env.STORAGE_DIR?.trim() || process.env.PRONTANALISES_STORAGE_DIR?.trim();
  return chosen ? path.resolve(chosen) : path.resolve(process.cwd(), 'storage');
}

export function getPersistedConfigPath(): string {
  const custom = process.env.RUNTIME_CONFIG_PATH?.trim();
  if (custom) return path.resolve(custom);
  return path.join(resolveStorageBaseDir(), 'config', 'prontanalises.secrets.json');
}

export function loadPersistedRuntimeConfig(): { loadedKeys: string[]; fileExists: boolean } {
  const filePath = getPersistedConfigPath();
  if (!fs.existsSync(filePath)) {
    return { loadedKeys: [], fileExists: false };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as PersistedRuntimeSecrets;
    const loadedKeys: string[] = [];
    const allowed: Array<keyof PersistedRuntimeSecrets> = [
      'SESSION_SECRET',
      'CLINICAL_ENCRYPTION_KEY',
      'DB_HOST',
      'DB_PORT',
      'DB_NAME',
      'DB_USER',
      'DB_PASSWORD',
      'APP_URL',
      'GOOGLE_SEARCH_CONSOLE_VERIFICATION',
    ];
    for (const key of allowed) {
      const existing = process.env[key]?.trim();
      const value = parsed[key];
      if (!existing && typeof value === 'string' && value.trim()) {
        process.env[key] = value.trim();
        loadedKeys.push(key);
      }
    }
    return { loadedKeys, fileExists: true };
  } catch {
    return { loadedKeys: [], fileExists: true };
  }
}

export function savePersistedRuntimeConfig(
  updates: Partial<PersistedRuntimeSecrets>,
): { persisted: boolean; reason?: string } {
  const filePath = getPersistedConfigPath();
  try {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    let current: PersistedRuntimeSecrets = {};
    if (fs.existsSync(filePath)) {
      try {
        current = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PersistedRuntimeSecrets;
      } catch {
        current = {};
      }
    }
    const merged: PersistedRuntimeSecrets = {
      ...current,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(filePath, JSON.stringify(merged, null, 2), { encoding: 'utf8', mode: 0o600 });
    try {
      fs.chmodSync(filePath, 0o600);
    } catch {
      // ignore chmod failures on filesystems that disallow POSIX modes
    }
    for (const [k, v] of Object.entries(updates)) {
      if (k !== 'updatedAt' && typeof v === 'string' && v.trim()) {
        process.env[k] = v.trim();
      }
    }
    return { persisted: true };
  } catch (err) {
    return {
      persisted: false,
      reason: err instanceof Error ? err.message : 'Sistema de arquivos somente leitura.',
    };
  }
}

export function canPersistToStorage(): boolean {
  const dir = path.dirname(getPersistedConfigPath());
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.write_test_${process.pid}_${Date.now()}`);
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}
