import { Paperclip } from 'lucide-react';
import { WorkbenchMenu } from './WorkbenchMenu';
import { useRef, useState } from 'react';
import { Camera, FileText, ImagePlus, LoaderCircle, Mic, Plus, Upload, X } from 'lucide-react';
import { attachmentAccept, type useMultimodalAgent } from '../hooks/useMultimodalAgent';

import type { useVoiceRecorder } from '../hooks/useVoiceRecorder';

type Voice = ReturnType<typeof useVoiceRecorder>;
type Controls = ReturnType<typeof useMultimodalAgent>;
type Choice = keyof typeof attachmentAccept;
const actionClass = 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-ink-850 text-fog-400 transition-colors hover:text-white disabled:opacity-40 lg:h-7 lg:w-7';

const amount = (n: number) => n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

export function AttachmentChips({ controls }: { controls: Controls }) {
  if (!controls.files.length && !controls.preparing) return null;
  return <div className="flex flex-wrap gap-1.5 px-1 pb-1.5 pt-2">
    {controls.files.map((file, i) => <span key={`${file.name}-${file.lastModified}-${i}`} className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-white/[0.09] bg-ink-850 pl-2.5 text-xs text-fog-200">
      <span className="truncate" title={file.name}>{file.name}</span><span className="shrink-0 font-mono tabular-nums text-fog-400">{amount(file.size)}</span>
      <button type="button" disabled={controls.clock.phase === 'running' || controls.clock.phase === 'uploading'} onClick={() => controls.remove(i)} aria-label={`移除 ${file.name}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-fog-400 hover:text-white lg:h-7 lg:w-7"><X size={13} /></button>
    </span>)}
    {controls.preparing && <span role="status" className="px-2 py-1 text-xs text-fog-400">准备附件中…</span>}
  </div>;
}

export function AttachmentClock({ controls }: { controls: Controls }) {
  const { clock, kind } = controls;
  if (clock.phase === 'uploading') return <span className="shrink-0 whitespace-nowrap font-mono text-xs tabular-nums text-fog-400">{clock.percent === 100 ? '已上传 · 等待解析' : `上传 ${clock.percent ?? 0}%`}</span>;
  const time = `${String(Math.floor(clock.seconds / 60)).padStart(2, '0')}:${String(clock.seconds % 60).padStart(2, '0')}`;
  const mobile = clock.phase === 'idle' ? (kind === 'quote' ? '≤50M · 2min' : '限时 2min') : clock.phase === 'running' ? `${time} / 02:00` : `耗时 ${time}`;
  const desktop = clock.phase === 'idle' ? (kind === 'quote' ? '≤50MB · 限时 02:00' : '限时 02:00') : clock.phase === 'running' ? `解析思考 ${time} / 02:00` : `本次耗时 ${time}`;
  return <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-mono text-xs tabular-nums ${clock.phase === 'running' && clock.seconds >= 90 ? 'text-warn' : 'text-fog-400'}`}>
    {clock.phase === 'running' && <span aria-hidden="true" className="hidden h-1.5 w-1.5 rounded-full bg-current motion-safe:animate-pulse lg:block" />}
    <span className="lg:hidden">{mobile}</span><span className="hidden lg:inline">{desktop}</span>
  </span>;
}

export function VoiceRecorderButton({ voice, disabled, className = '' }: { voice: Voice; disabled?: boolean; className?: string }) {
  return <button type="button" disabled={disabled || voice.busy} onClick={() => void voice.start()} aria-label="直接录音" title="直接录音" className={actionClass + ' ' + className}>
    <Mic size={16} />
  </button>;
}

export function VoiceRecorderStatus({ voice }: { voice: Voice }) {
  if (!voice.busy) return null;
  const time = String(Math.floor(voice.seconds / 60)).padStart(2, '0') + ':' + String(voice.seconds % 60).padStart(2, '0');
  return <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-x-2 rounded-lg border border-white/[0.08] bg-ink-850 px-2.5 text-xs text-fog-200">
    <div className="flex min-h-10 items-center gap-2 whitespace-nowrap">
      {voice.phase === 'recording' ? <>
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-signal motion-safe:animate-pulse" />
        <span className="sr-only" role="status">正在录音</span>
        <span className="font-mono tabular-nums">{time}</span>
        <span aria-hidden="true" className="flex h-3 items-center gap-0.5 text-signal">
          <span className="h-1.5 w-0.5 rounded-full bg-current motion-safe:animate-pulse" />
          <span className="h-3 w-0.5 rounded-full bg-current motion-safe:animate-pulse [animation-delay:150ms]" />
          <span className="h-2 w-0.5 rounded-full bg-current motion-safe:animate-pulse [animation-delay:300ms]" />
        </span>
      </> : <>
        <LoaderCircle size={14} className="motion-safe:animate-spin" aria-hidden="true" />
        <span role="status">{voice.phase === 'requesting' ? '正在请求麦克风权限…' : '正在转写…'}</span>
      </>}
    </div>
    <div className="ml-auto flex shrink-0 items-center gap-1">
      <button type="button" onClick={() => voice.cancel()} className="btn-ghost-ink min-h-10 px-2 lg:min-h-8">取消</button>
      {voice.phase === 'recording' && <button type="button" onClick={voice.finish} className="min-h-10 whitespace-nowrap rounded-lg px-2 font-medium text-white hover:bg-white/[0.08] lg:min-h-8">完成转文字</button>}
    </div>
  </div>;
}

export function AttachmentControls({ controls, voice }: { controls: Controls; voice: Voice }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const docs = useRef<HTMLInputElement>(null);
  const images = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const audio = useRef<HTMLInputElement>(null);
  const inputs = { document: docs, image: images, audio };
  const disabled = voice.busy || controls.clock.phase === 'running' || controls.clock.phase === 'uploading' || controls.preparing;
  const fileInput = (choice: Choice) => <input key={choice} ref={inputs[choice]} type="file" accept={attachmentAccept[choice]} multiple hidden aria-label={choice === 'document' ? '选择文档文件' : choice === 'image' ? '选择图片文件' : '选择音频文件'}
    onChange={(e) => { void controls.addFiles(Array.from(e.currentTarget.files ?? [])); e.currentTarget.value = ''; }} />;
  const documentButton = <button type="button" disabled={disabled} onClick={() => { setMobileOpen(false); docs.current?.click(); }} aria-label="上传文档或表格" title="上传文档或表格" className={actionClass}><FileText size={16} /></button>;
  const imageButton = <button type="button" disabled={disabled} onClick={() => { setMobileOpen(false); images.current?.click(); }} aria-label="上传图片" title="上传图片" className={actionClass}><ImagePlus size={16} /></button>;
  const uploadAudio = (label?: string) => <button type="button" disabled={disabled} onClick={() => { setMobileOpen(false); audio.current?.click(); }} aria-label="上传录音文件" title="上传录音文件" className={actionClass + (label ? ' !w-auto px-1.5 text-xs' : '')}>
    {label ?? <Upload size={14} />}
  </button>;

  return <div className="relative flex shrink-0 items-center gap-1">
    {controls.kind === 'quote' && fileInput('document')}{fileInput('image')}{fileInput('audio')}
    {controls.kind === 'quote' && <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="拍摄图片"
      onChange={(e) => { void controls.addFiles(Array.from(e.currentTarget.files ?? [])); e.currentTarget.value = ''; }} />}
    <div className="hidden items-center gap-1 lg:flex">
      {controls.kind === 'quote' ? (
        <WorkbenchMenu label="添加附件" className="wb-up wb-files" trigger={<Paperclip size={19} />}>
          {documentButton}{imageButton}{uploadAudio()}
        </WorkbenchMenu>
      ) : <>{imageButton}<VoiceRecorderButton voice={voice} disabled={disabled} />{uploadAudio()}</>}
    </div>
    {controls.kind === 'quote' ? <>
      <button type="button" aria-expanded={mobileOpen && !voice.busy} disabled={disabled} onClick={() => setMobileOpen(!mobileOpen)} aria-label="展开附件操作" className={actionClass + ' lg:hidden'}><Plus size={18} /></button>
      {mobileOpen && !voice.busy && <div className="absolute bottom-full left-0 z-30 mb-1.5 flex min-w-max gap-1.5 rounded-xl border border-white/10 bg-ink-900 p-2 pb-[max(8px,env(safe-area-inset-bottom))] shadow-ink-raised lg:hidden" aria-label="附件操作">
        {documentButton}{imageButton}
        <button type="button" disabled={disabled} onClick={() => { setMobileOpen(false); camera.current?.click(); }} aria-label="拍照" title="拍照" className={actionClass}><Camera size={16} /></button>
        {uploadAudio('上传录音文件')}
      </div>}
    </> : <div className="flex gap-1 lg:hidden">
      {imageButton}<VoiceRecorderButton voice={voice} disabled={disabled} />{uploadAudio('传录音')}
    </div>}
  </div>;
}
