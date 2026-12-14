import { RequestHandler, Router } from 'express';
import { aiRateLimiter } from '../middleware/rateLimit';
import { AppServiceError } from '../middleware/errorHandler';
import { markProcessing, readMultipart, readProcessingPhase, reserveUpload, withRequestAbort } from '../middleware/agentUpload';
import { extractAttachmentContext, type AgentKind } from '../services/attachmentUnderstanding';
import {
  quoteAgentRequestSchema,
  runQuoteAgent,
} from '../services/quoteAgentService';
import {
  runScriptAgent,
  scriptAgentRequestSchema,
} from '../services/scriptAgentService';

export const agentRouter = Router();

agentRouter.get('/upload-phase/:id', (req, res) => { res.json(readProcessingPhase(req)); });


function executeAgent<T>(
  kind: AgentKind,
  schema: { parse(input: unknown): T },
  run: (input: T, signal: AbortSignal, attachmentContext?: string) => Promise<unknown>,
): RequestHandler {
  return async (req, res, next) => {
    const client = new AbortController();
    const abort = new AbortController();
    const uploadSignal = AbortSignal.any([client.signal, abort.signal]);
    const disconnect = () => { if (!res.writableFinished) client.abort(); };
    let allocation: Awaited<ReturnType<typeof reserveUpload>> | undefined;
    let work: Promise<unknown> | undefined;
    let deadline: AbortSignal | undefined;
    let clearPhase: (() => void) | undefined;
    res.once('close', disconnect);
    try {
      let raw: unknown = req.body;
      if (req.is('multipart/form-data')) {
        work = (async () => {
          const reservation = await reserveUpload(req);
          if (uploadSignal.aborted) { await reservation.release(); uploadSignal.throwIfAborted(); }
          allocation = reservation;
          await readMultipart(req, res, reservation.directory, kind, (error) => abort.abort(error));
        })();
        await withRequestAbort(work, uploadSignal);
        try { raw = JSON.parse(req.body?.payload ?? ''); }
        catch { throw new AppServiceError(400, 'INVALID_ATTACHMENT_PAYLOAD', '附件表单缺少有效的请求信息'); }
      }
      deadline = AbortSignal.timeout(120_000);
      const signal = AbortSignal.any([uploadSignal, deadline]);
      if (allocation) clearPhase = markProcessing(req);
      work = (async () => {
        const input = schema.parse(raw);
        if (!allocation) return run(input, signal);
        const files = Array.isArray(req.files) ? req.files : [];
        const context = await extractAttachmentContext(files, kind, allocation.directory, signal);
        signal.throwIfAborted();
        const result = await run(input, signal, context.text);
        if (context.notices.length && result && typeof result === 'object') return { ...result, attachmentNotices: context.notices };
        return result;
      })();
      const result = await withRequestAbort(work, signal);
      if (!client.signal.aborted) res.json(result);
    } catch (error) {
      if (client.signal.aborted) return;
      if (!req.complete && (deadline?.aborted || abort.signal.aborted)) {
        res.setHeader('Connection', 'close');
        res.once('finish', () => req.destroy());
      }
      if (deadline?.aborted) next(new AppServiceError(504, 'AGENT_TIMEOUT', '附件解析或模型思考已达到 2 分钟上限，请缩小附件或改用文字重试'));
      else next(error);
    } finally {
      res.off('close', disconnect);
      clearPhase?.();
      if (!req.complete && client.signal.aborted) req.destroy();
      if ((uploadSignal.aborted || deadline?.aborted) && allocation) await Promise.race([work?.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 1500))]);
      try { await allocation?.release(); } catch { console.error('[AgentUpload] temporary cleanup failed'); }
    }
  };
}

agentRouter.post('/quote', aiRateLimiter, executeAgent('quote', quoteAgentRequestSchema, runQuoteAgent));
agentRouter.post('/script', aiRateLimiter, executeAgent('script', scriptAgentRequestSchema, runScriptAgent));
