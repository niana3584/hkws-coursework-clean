import { useEffect, useRef, useState } from 'react';
import { ApiClientError, apiRequest } from '../services/apiClient';

const MAX_RECORDING_MS = 60_000;
const MIME_PREFERENCES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

export function useVoiceRecorder(onText: (text: string) => void, onError: (message: string) => void, uploadHint = '在「+」菜单上传录音文件') {
  const [phase, setPhase] = useState<'idle' | 'requesting' | 'recording' | 'transcribing'>('idle');
  const [seconds, setSeconds] = useState(0);
  const generation = useRef(0);
  const recorder = useRef<MediaRecorder>();
  const stream = useRef<MediaStream>();
  const controller = useRef<AbortController>();
  const timeout = useRef<ReturnType<typeof setTimeout>>();
  const interval = useRef<ReturnType<typeof setInterval>>();
  const callbacks = useRef({ onText, onError });
  callbacks.current = { onText, onError };

  const dispose = () => {
    clearTimeout(timeout.current);
    clearInterval(interval.current);
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = undefined;
    recorder.current = undefined;
  };

  const cancel = (render = true) => {
    generation.current++;
    controller.current?.abort();
    controller.current = undefined;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    dispose();
    if (render) setPhase('idle');
  };

  useEffect(() => () => cancel(false), []);

  const finish = () => {
    if (recorder.current?.state !== 'recording') return;
    clearTimeout(timeout.current);
    clearInterval(interval.current);
    setPhase('transcribing');
    recorder.current.stop();
  };

  const start = async () => {
    if (phase !== 'idle') return;
    if (!window.isSecureContext || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      callbacks.current.onError(!window.isSecureContext && window.location.protocol === 'http:'
        ? '当前为 HTTP 访问，浏览器禁止网页直接调用麦克风；请升级 HTTPS 后使用网页直录，当前可先用手机输入法语音键，或' + uploadHint + '。'
        : '此浏览器无法调用麦克风。可使用手机输入法语音键，或上传已有录音。');
      return;
    }
    if (typeof MediaRecorder === 'undefined') { callbacks.current.onError('此浏览器不支持网页录音，可用输入法语音键或上传已有录音。'); return; }

    const token = ++generation.current;
    setSeconds(0);
    setPhase('requesting');
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation.current !== token) { media.getTracks().forEach((track) => track.stop()); return; }
      stream.current = media;
      const mimeType = MIME_PREFERENCES.find((type) => MediaRecorder.isTypeSupported?.(type));
      const handle = new MediaRecorder(media, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      recorder.current = handle;
      handle.ondataavailable = ({ data }) => {
        if (generation.current === token && data.size) chunks.push(data);
      };
      handle.onerror = () => {
        if (generation.current !== token) return;
        cancel();
        callbacks.current.onError('录音中断，请检查麦克风后重试。');
      };
      handle.onstop = async () => {
        if (generation.current !== token) return;
        dispose();
        if (!chunks.length) { setPhase('idle'); callbacks.current.onError('没有录到有效音频，请重试。'); return; }
        const type = (handle.mimeType || chunks[0].type || 'audio/webm').split(';')[0];
        const ext = type.includes('mp4') || type.includes('m4a') ? 'm4a' : type.includes('ogg') ? 'ogg' : type.includes('wav') ? 'wav' : type.includes('mpeg') ? 'mp3' : 'webm';
        const form = new FormData();
        form.set('audio', new Blob(chunks, { type }), `recording.${ext}`);
        const current = new AbortController();
        controller.current = current;
        setPhase('transcribing');
        try {
          const result = await apiRequest<{ text: string }>('/api/multimodal/transcribe', { method: 'POST', body: form, timeoutMs: 40_000, signal: current.signal });
          if (generation.current === token) {
            const text = result.text.trim();
            if (text) callbacks.current.onText(text);
            else callbacks.current.onError('没有识别到文字，请再说一次。');
          }
        } catch (error) {
          if (generation.current === token) callbacks.current.onError(error instanceof ApiClientError ? error.message : '转写失败，请重试。');
        } finally {
          if (generation.current === token) { controller.current = undefined; setPhase('idle'); }
        }
      };
      handle.start(500);
      setPhase('recording');
      const startTime = performance.now();
      interval.current = setInterval(() => setSeconds(Math.min(60, Math.floor((performance.now() - startTime) / 1000))), 200);
      timeout.current = setTimeout(finish, MAX_RECORDING_MS);
    } catch (error) {
      if (generation.current !== token) return;
      dispose();
      setPhase('idle');
      callbacks.current.onError(error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name)
        ? '麦克风权限未开启，请在浏览器的网站权限中允许麦克风后重试。'
        : '无法连接麦克风，请检查设备后重试，或使用输入法语音键。');
    }
  };

  return { phase, seconds, start, finish, cancel, busy: phase !== 'idle' };
}
