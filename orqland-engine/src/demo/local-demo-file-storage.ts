// [DEMO] Demo branch only — never merged.
import { Injectable } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { dirname, join, resolve, sep } from 'path';
import { KycCryptoService } from '@/modules/delivery/services/kyc/kyc-crypto.service';
import type { DeliveryFileStorage } from '@/modules/delivery/services/files/delivery-file-storage';

/**
 * Lets the demo run without Firebase: with no FIREBASE_STORAGE_BUCKET (or DEMO_FILE_STORAGE=local) documents and
 * proof photos are AES-256-GCM encrypted to local disk (DEMO_UPLOAD_DIR, default .data/demo-uploads).
 */
@Injectable()
export class LocalDemoFileStorage implements DeliveryFileStorage {
  private readonly root = resolve(process.env.DEMO_UPLOAD_DIR ?? '.data/demo-uploads');

  constructor(private readonly crypto: KycCryptoService) {}

  async put(key: string, data: Buffer): Promise<void> {
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, this.crypto.encryptBuffer(data), { mode: 0o600 });
  }

  async get(key: string): Promise<Buffer> {
    return this.crypto.decryptBuffer(await readFile(this.pathFor(key)));
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  private pathFor(key: string): string {
    const path = resolve(join(this.root, key));
    if (!path.startsWith(this.root + sep)) throw new Error('Invalid storage key');
    return path;
  }
}

export const useLocalDemoStorage = () => process.env.DEMO_FILE_STORAGE === 'local' || (!process.env.FIREBASE_STORAGE_BUCKET && process.env.NODE_ENV !== 'production');
