import type { Env } from '@/config/env';
import { LocalStorageService } from './local.storage';
import { MemoryStorageService } from './memory.storage';
import { S3StorageService } from './s3.storage';
import type { StorageService } from './storage.service';

export * from './storage.service';
export { MemoryStorageService } from './memory.storage';
export { S3StorageService } from './s3.storage';
export { LocalStorageService } from './local.storage';

export function createStorageService(env: Env): StorageService {
  if (env.STORAGE_PROVIDER === 'memory') return new MemoryStorageService();
  if (env.STORAGE_PROVIDER === 'local') {
    return new LocalStorageService({ dir: env.STORAGE_LOCAL_DIR, publicApiUrl: env.PUBLIC_API_URL, secret: env.JWT_SECRET });
  }
  return new S3StorageService({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    accessKeyId: env.S3_ACCESS_KEY,
    secretAccessKey: env.S3_SECRET_KEY,
    bucket: env.S3_BUCKET,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    publicUrl: env.S3_PUBLIC_URL,
  });
}
