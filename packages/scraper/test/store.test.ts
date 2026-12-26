import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeJsonAtomic } from '../src/store.ts';

describe('writeJsonAtomic', () => {
  it('writes JSON and leaves no temp file behind', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mt-'));
    const file = path.join(dir, 'nested', 'x.json');
    await writeJsonAtomic(file, { a: 1 });
    expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual({ a: 1 });
    expect(await fs.readdir(path.dirname(file))).toEqual(['x.json']);
    await fs.rm(dir, { recursive: true });
  });
});
