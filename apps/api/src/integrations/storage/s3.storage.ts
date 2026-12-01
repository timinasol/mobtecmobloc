import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { StorageService, type ArquivoSalvo } from './storage.service';

export interface S3Config {
  endpoint?: string;
  region: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  bucket: string;
  forcePathStyle: boolean;
  publicUrl?: string;
}

/** S3 compatível (AWS S3 em produção, MinIO local). */
export class S3StorageService extends StorageService {
  readonly provider = 's3';
  private readonly client: S3Client;
  private bucketPronto = false;

  constructor(private readonly cfg: S3Config) {
    super();
    this.client = new S3Client({
      endpoint: cfg.endpoint,
      region: cfg.region,
      forcePathStyle: cfg.forcePathStyle,
      credentials: cfg.accessKeyId && cfg.secretAccessKey ? { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey } : undefined,
    });
  }

  private async garantirBucket() {
    if (this.bucketPronto) return;
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.cfg.bucket }));
    } catch {
      await this.client.send(new CreateBucketCommand({ Bucket: this.cfg.bucket }));
    }
    this.bucketPronto = true;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<ArquivoSalvo> {
    await this.garantirBucket();
    await this.client.send(new PutObjectCommand({ Bucket: this.cfg.bucket, Key: key, Body: body, ContentType: contentType }));
    return { key, tamanhoBytes: body.length, contentType };
  }

  async get(key: string): Promise<Buffer> {
    const r = await this.client.send(new GetObjectCommand({ Bucket: this.cfg.bucket, Key: key }));
    const bytes = await r.Body?.transformToByteArray();
    if (!bytes) throw new Error(`Arquivo ${key} vazio`);
    return Buffer.from(bytes);
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.cfg.bucket, Key: key }));
  }

  async signedUrl(key: string, expiresInSeconds = 900): Promise<string> {
    if (this.cfg.publicUrl) return `${this.cfg.publicUrl.replace(/\/$/, '')}/${key}`;
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.cfg.bucket, Key: key }), { expiresIn: expiresInSeconds });
  }

  async ping(): Promise<void> {
    await this.garantirBucket();
  }
}
