import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '../../..');
export const ENV_FILE = path.join(ROOT, '.env');
export const PROFILE_DIR = path.join(ROOT, '.browser-profile');
export const DATA_DIR = path.join(ROOT, 'data');
export const DEBUG_DIR = path.join(DATA_DIR, 'debug');
