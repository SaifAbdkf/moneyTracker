import path from 'node:path';
import { DATA_DIR, ROOT } from '@moneytracker/shared/store';

export { DATA_DIR, ROOT };
export const ENV_FILE = path.join(ROOT, '.env');
export const PROFILE_DIR = path.join(ROOT, '.browser-profile');
export const DEBUG_DIR = path.join(DATA_DIR, 'debug');
