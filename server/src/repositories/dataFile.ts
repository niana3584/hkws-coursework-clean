import fs from 'node:fs';
import path from 'node:path';
import { AppServiceError } from '../middleware/errorHandler';

// Both src/repositories and dist/repositories are two levels below the data root.
const dataDir = path.resolve(__dirname, '../../data');

export function createDataReader<T>(relativePath: string, parse: (content: string) => T): () => T {
  const filename = path.join(dataDir, relativePath);
  let cache: { mtime: number; ctime: number; value: T } | undefined;

  return () => {
    try {
      const stat = fs.statSync(filename);
      if (!cache || cache.mtime !== stat.mtimeMs || cache.ctime !== stat.ctimeMs) {
        const value = parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''));
        cache = { mtime: stat.mtimeMs, ctime: stat.ctimeMs, value };
      }
      return cache.value;
    } catch {
      console.error(`[Data] 校验读取失败，请检查 server/data/${relativePath}`);
      throw new AppServiceError(503, 'DATA_UNAVAILABLE', '业务数据暂不可用，请联系管理员。');
    }
  };
}
