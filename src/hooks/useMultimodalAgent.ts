import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { AI_REQUEST_TIMEOUT_MS, type AgentUploadProgress } from '../services/apiClient';

export const attachmentAccept = {
  document: '.xlsx,.xls,.csv,.docx,.pdf,.txt,.md',
  image: '.jpg,.jpeg,.png,.webp',
  audio: '.mp3,.wav,.m4a,.ogg,.webm,.amr',
};
const maxBytes = 50 * 1024 ** 2;
const maxOfficeBytes = 20 * 1024 ** 2;

async function compressPicture(file: File) {
  if (!/\.(?:jpe?g|png|webp)$/i.test(file.name) || file.size > 30 * 1024 ** 2 || !('createImageBitmap' in window)) return file;
  const bitmap = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    if (ratio === 1 && file.size < 500_000) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return file;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }) : file;
  } finally { bitmap.close(); }
}

export function useMultimodalAgent(kind: 'quote' | 'script', onError: (message: string) => void) {
  const [files, setFiles] = useState<File[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [clock, setClock] = useState<{ phase: 'idle' | 'uploading' | 'running' | 'done'; seconds: number; percent?: number }>({ phase: 'idle', seconds: 0 });
  const queue = useRef<File[]>([]);
  const preparingRef = useRef(false);
  const controller = useRef<AbortController>();
  const clearTimer = useRef<ReturnType<typeof setTimeout>>();
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
      clearTimeout(clearTimer.current);
    };
  }, []);

  const resetClock = () => {
    if (controller.current) return;
    clearTimeout(clearTimer.current);
    setClock({ phase: 'idle', seconds: 0 });
  };

  const addFiles = async (selected: File[]) => {
    if (controller.current || preparingRef.current || !selected.length) return;
    resetClock();
    const valid = [attachmentAccept.image, attachmentAccept.audio, ...(kind === 'quote' ? [attachmentAccept.document] : [])].join(',').split(',');
    if (selected.some((file) => !valid.includes(file.name.toLowerCase().match(/\.[^.]+$/)?.[0] ?? '') || file.size === 0)) {
      onError('有空文件或格式不受支持，请重新选择'); return;
    }
    if (selected.length + queue.current.length > 3) { onError('每次最多添加 3 个附件'); return; }
    const largeOffice = selected.find((file) => /\.(xlsx|xls|docx)$/i.test(file.name) && file.size > maxOfficeBytes);
    if (largeOffice) { onError(`${largeOffice.name} 超过表格或 Word 的 20 MB 单文件上限`); return; }
    if ([...queue.current, ...selected].reduce((total, file) => total + file.size, 0) >= maxBytes - 256 * 1024) { onError('本次上传总量不能超过 50 MB（含表单开销）'); return; }
    preparingRef.current = true;
    setPreparing(true);
    try {
      const next = [];
      for (const file of selected) next.push(await compressPicture(file).catch(() => file));
      if (alive.current) { queue.current = [...queue.current, ...next]; setFiles(queue.current); }
    } finally { preparingRef.current = false; if (alive.current) setPreparing(false); }
  };

  const remove = (index: number) => {
    if (controller.current) return;
    queue.current = queue.current.filter((_file, fileIndex) => index !== fileIndex);
    setFiles(queue.current);
    resetClock();
  };

  const paste = (event: ClipboardEvent<HTMLElement>) => {
    const images = Array.from(event.clipboardData.items).flatMap((item, index) => {
      const file = item.type.startsWith('image/') ? item.getAsFile() : null;
      return file ? [new File([file], `截图-${index + 1}.${file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/webp' ? 'webp' : 'png'}`, { type: file.type })] : [];
    });
    if (images.length) { event.preventDefault(); void addFiles(images); }
  };

  const run = async <T,>(task: (selected: File[], signal: AbortSignal, uploadProgress: AgentUploadProgress) => Promise<T>) => {
    if (controller.current || preparingRef.current) throw new Error('附件仍在准备中');
    clearTimeout(clearTimer.current);
    const active = new AbortController();
    controller.current = active;
    let start: number | undefined;
    let interval: ReturnType<typeof setInterval> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const elapsed = () => start == null ? 0 : Math.min(120, Math.floor((performance.now() - start) / 1000));
    const beginProcessing = (elapsedMs = 0) => {
      if (active.signal.aborted || start != null) return;
      start = performance.now() - elapsedMs;
      setClock({ phase: 'running', seconds: elapsed() });
      interval = setInterval(() => setClock({ phase: 'running', seconds: elapsed() }), 200);
      timeout = setTimeout(() => active.abort(new DOMException('解析思考已达到 2 分钟上限', 'TimeoutError')), Math.max(0, AI_REQUEST_TIMEOUT_MS - elapsedMs));
    };
    const selected = queue.current;
    if (selected.length) setClock({ phase: 'uploading', seconds: 0, percent: 0 });
    else beginProcessing();
    try {
      const output = await task(selected, active.signal, {
        onProgress: (percent) => { if (start == null) setClock({ phase: 'uploading', seconds: 0, percent }); },
        onProcessing: beginProcessing,
      });
      if (active.signal.aborted) throw active.signal.reason;
      queue.current = [];
      setFiles([]);
      return output;
    } catch (error) {
      if (active.signal.reason instanceof DOMException && active.signal.reason.name === 'TimeoutError') throw active.signal.reason;
      throw error;
    } finally {
      controller.current = undefined;
      clearInterval(interval);
      clearTimeout(timeout);
      if (alive.current) {
        if (start == null) setClock({ phase: 'idle', seconds: 0 });
        else {
          setClock({ phase: 'done', seconds: elapsed() });
          clearTimer.current = setTimeout(() => setClock({ phase: 'idle', seconds: 0 }), 5000);
        }
      }
    }
  };

  return { kind, files, preparing, clock, addFiles, remove, paste, resetClock, run };
}
