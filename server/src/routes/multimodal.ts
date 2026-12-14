import { Router } from 'express';
import { MAX_VOICE_UPLOAD, readMultipart, reserveUpload, withRequestAbort } from '../middleware/agentUpload';
import { AppServiceError } from '../middleware/errorHandler';
import { aiRateLimiter } from '../middleware/rateLimit';
import { audioRecognitionModel, recognizeAudio } from '../services/attachmentUnderstanding';

export const multimodalRouter = Router();

multimodalRouter.post('/transcribe', aiRateLimiter, async (req, res, next) => {
  const disconnected = new AbortController();
  const uploadAbort = new AbortController();
  const uploadSignal = AbortSignal.any([disconnected.signal, uploadAbort.signal]);
  const onClose = () => { if (!res.writableFinished) disconnected.abort(); };
  let allocation: Awaited<ReturnType<typeof reserveUpload>> | undefined;
  let work: Promise<unknown> | undefined;
  let deadline: AbortSignal | undefined;
  res.once('close', onClose);
  try {
    if (!req.is('multipart/form-data')) throw new AppServiceError(415, 'INVALID_AUDIO_PAYLOAD', '请通过 audio 字段上传一段录音');
    const uploading = (async () => {
      const reservation = await reserveUpload(req, MAX_VOICE_UPLOAD + 32 * 1024);
      if (uploadSignal.aborted) { await reservation.release(); uploadSignal.throwIfAborted(); }
      allocation = reservation;
      await readMultipart(req, res, reservation.directory, 'transcribe', (error) => uploadAbort.abort(error));
      return reservation;
    })();
    work = uploading;
    const reservation = await withRequestAbort(uploading, uploadSignal);
    if (!req.file?.size) throw new AppServiceError(400, 'NO_AUDIO', '录音为空，请重录');
    if (req.file.size > MAX_VOICE_UPLOAD) throw new AppServiceError(413, 'AUDIO_TOO_LARGE', '单段录音上限为 20 MB');
    const startedAt = Date.now();
    deadline = AbortSignal.timeout(30_000);
    const signal = AbortSignal.any([deadline, uploadSignal]);
    const recognition = recognizeAudio(req.file, reservation.directory, signal, 60);
    work = recognition;
    const text = await withRequestAbort(recognition, signal);
    res.json({ text, durationMs: Date.now() - startedAt, modelUsed: audioRecognitionModel() });
  } catch (error) {
    if (disconnected.signal.aborted) return;
    if (!req.complete && uploadAbort.signal.aborted) {
      res.setHeader('Connection', 'close');
      res.once('finish', () => req.destroy());
    }
    next(deadline?.aborted ? new AppServiceError(504, 'TRANSCRIBE_TIMEOUT', '转写超过 30 秒，请重试或缩短录音') : error);
  } finally {
    res.off('close', onClose);
    if (!req.complete && disconnected.signal.aborted) req.destroy();
    if (allocation && (uploadSignal.aborted || deadline?.aborted)) await Promise.race([work?.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 1500))]);
    try { await allocation?.release(); } catch { console.error('[VoiceUpload] temporary cleanup failed'); }
  }
});
