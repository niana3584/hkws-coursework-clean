import { randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readdir, rm, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Request, Response } from 'express';
import multer from 'multer';
import { AppServiceError } from './errorHandler';
import { SESSION_COOKIE_NAME } from './auth';
import { type AgentKind, supportsAttachment } from '../services/attachmentUnderstanding';

export const MAX_UPLOAD = 50 * 1024 ** 2;
export const MAX_VOICE_UPLOAD = 20 * 1024 ** 2;
const OFFICE_UPLOAD = 20 * 1024 ** 2;
const CLEANUP_INTERVAL_MS = 10 * 60_000;
const MAX_ATTACHMENTS = 3;
const RESERVE_BYTES = 256 * 1024 ** 2;
let activeUploads = 0;
const activeDirectories = new Set<string>();
const phases = new Map<string, { session: string; startedAt: number }>();
const uploadRoot = () => path.resolve(process.env.ATTACHMENT_TMP_DIR || path.join(tmpdir(), 'horizon-agent-uploads'));

export function markProcessing(req: Request) {
  const id = req.get('X-Agent-Upload-Id');
  const session = req.cookies?.[SESSION_COOKIE_NAME];
  if (!id || !/^[a-f0-9]{32}$/.test(id) || typeof session !== 'string') return () => {};
  phases.set(id, { session, startedAt: Date.now() });
  return () => phases.delete(id);
}

export function readProcessingPhase(req: Request) {
  const phase = typeof req.params.id === 'string' ? phases.get(req.params.id) : undefined;
  return phase && phase.session === req.cookies?.[SESSION_COOKIE_NAME]
    ? { processing: true, elapsedMs: Math.max(0, Date.now() - phase.startedAt) }
    : { processing: false };
}

export async function cleanupExpiredUploads(now = Date.now()) {
  const root = uploadRoot();
  const entries = await readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^request-[a-zA-Z0-9]+$/.test(entry.name)) continue;
    const directory = path.resolve(root, entry.name);
    if (path.dirname(directory) !== root || activeDirectories.has(directory)) continue;
    const stat = await lstat(directory).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
    if (stat?.isDirectory() && now - stat.mtimeMs > CLEANUP_INTERVAL_MS && !activeDirectories.has(directory)) {
      await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
    }
  }
}

export function startUploadCleanup() {
  const sweep = () => { void cleanupExpiredUploads().catch(() => console.warn('[AgentUpload] residual cleanup failed')); };
  sweep();
  const timer = setInterval(sweep, CLEANUP_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}

export async function reserveUpload(req: Request, limit = MAX_UPLOAD) {
  const contentBytes = Number(req.headers['content-length']);
  if (Number.isFinite(contentBytes) && contentBytes > limit) throw new AppServiceError(413, 'UPLOAD_TOO_LARGE', limit === MAX_UPLOAD ? '附件请求总大小上限为 50 MB' : '单段录音上限为 20 MB');
  if (activeUploads >= 1) throw new AppServiceError(429, 'ATTACHMENT_BUSY', '正在接收或处理另一份附件，请稍后重试');
  activeUploads++;
  try {
    const root = uploadRoot();
    await mkdir(root, { recursive: true, mode: 0o700 });
    const disk = await statfs(root, { bigint: true });
    const required = BigInt(Number.isSafeInteger(contentBytes) && contentBytes > 0 ? contentBytes : limit);
    if (disk.bavail * disk.bsize < required + BigInt(RESERVE_BYTES)) throw new AppServiceError(507, 'UPLOAD_DISK_FULL', '服务器临时磁盘空间不足，请缩小文件后重试');
    const directory = await mkdtemp(path.join(root, 'request-'));
    activeDirectories.add(directory);
    return { directory, release: async () => {
      try { await rm(directory, { recursive: true, force: true, maxRetries: 7, retryDelay: 150 }); }
      finally { activeDirectories.delete(directory); activeUploads--; }
    } };
  } catch (error) { activeUploads--; throw error; }
}

const voiceMimes = new Set(['audio/webm', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/mpeg']);

export function readMultipart(req: Request, res: Response, directory: string, kind: AgentKind | 'transcribe', abort: (error: Error) => void) {
  const isVoice = kind === 'transcribe';
  const requestLimit = isVoice ? MAX_VOICE_UPLOAD + 32 * 1024 : MAX_UPLOAD;
  const storage = multer.diskStorage({ destination: directory, filename: (_req, _file, done) => done(null, randomUUID()) });
  const writeFile = storage._handleFile.bind(storage);
  storage._handleFile = (request, file, done) => {
    if (/\.(xlsx|xls|docx)$/i.test(file.originalname)) {
      let written = 0;
      const count = (chunk: Buffer) => {
        written += chunk.length;
        if (written <= OFFICE_UPLOAD) return;
        file.stream.off('data', count);
        abort(new AppServiceError(413, 'OFFICE_FILE_TOO_LARGE', 'XLSX、XLS 和 DOCX 单个文件不能超过 20 MB'));
      };
      file.stream.on('data', count);
      writeFile(request, file, (error, result) => { file.stream.off('data', count); done(error, result); });
    } else writeFile(request, file, done);
  };
  const multipart = multer({
    storage,
    defParamCharset: 'utf8',
    limits: isVoice ? { fileSize: MAX_VOICE_UPLOAD + 1, files: 1, fields: 0, parts: 2 } : { fileSize: MAX_UPLOAD, files: MAX_ATTACHMENTS, fields: 1, fieldSize: 256 * 1024, parts: MAX_ATTACHMENTS + 2 },
    fileFilter: (_req, file, done) => {
      const supported = isVoice
        ? voiceMimes.has(file.mimetype.toLowerCase().split(';')[0].trim()) && /\.(webm|mp4|m4a|ogg|wav|mp3|mpeg)$/i.test(file.originalname)
        : supportsAttachment(kind, file.originalname);
      if (!supported) {
        done(new AppServiceError(415, 'UNSUPPORTED_ATTACHMENT', isVoice ? '不支持此录音格式，请重录' : '此功能不支持所选文件格式')); return;
      }
      done(null, true);
    },
  });
  const upload = isVoice ? multipart.single('audio') : multipart.array('files', MAX_ATTACHMENTS);
  return new Promise<void>((resolve, reject) => {
    let received = 0;
    const count = (chunk: Buffer) => {
      received += chunk.length;
      if (received > requestLimit) { req.off('data', count); abort(new AppServiceError(413, 'UPLOAD_TOO_LARGE', isVoice ? '单段录音上限为 20 MB' : '附件请求总大小上限为 50 MB')); }
    };
    upload(req, res, (error: unknown) => {
      req.off('data', count);
      if (error instanceof multer.MulterError) reject(new AppServiceError(413, error.code, isVoice ? '请上传一段不超过 20 MB 的录音' : '附件超过文件大小、数量或表单字段限制'));
      else if (error instanceof AppServiceError) reject(error);
      else if (error) reject(new AppServiceError(400, 'INVALID_MULTIPART', '附件上传不完整或表单格式无效'));
      else resolve();
    });
    if (!req.readableEnded) req.on('data', count);
  });
}

export async function withRequestAbort<T>(work: Promise<T>, signal: AbortSignal) {
  let cancel: (() => void) | undefined;
  const stopped = new Promise<never>((_resolve, reject) => {
    cancel = () => reject(signal.reason);
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
  });
  try { return await Promise.race([work, stopped]); }
  finally { if (cancel) signal.removeEventListener('abort', cancel); }
}
