import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { SaxesParser } from 'saxes';
import { open } from 'yauzl';
import { AppServiceError } from '../middleware/errorHandler';

export const TEXT_LIMIT = 60_000;

export function runExtractor(command: string, args: string[], signal: AbortSignal, maxBuffer = 256 * 1024, cwd?: string) {
  return new Promise<string>((resolve, reject) => {
    if (process.platform === 'linux' && command !== process.execPath) {
      // Cap native parser memory individually so a malformed document cannot exhaust the host.
      args = ['-c', 'ulimit -v 460800; exec "$@"', 'attachment-parser', command, ...args];
      command = '/bin/sh';
    }
    execFile(command, args, { signal, killSignal: 'SIGKILL', windowsHide: true, maxBuffer, encoding: 'utf8', cwd }, (error, stdout) => {
      if (signal.aborted) { reject(signal.reason); return; }
      if (error?.code === 'ENOENT' || error?.code === 127) { reject(new AppServiceError(503, 'ATTACHMENT_TOOL_UNAVAILABLE', '服务器未安装附件解析工具，请联系管理员')); return; }
      if (error && error.code !== 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') { reject(new AppServiceError(422, 'ATTACHMENT_PARSE_FAILED', '附件格式无法读取或文件已加密')); return; }
      resolve(stdout.slice(0, TEXT_LIMIT));
    });
  });
}

export async function readTextFile(filename: string, signal: AbortSignal) {
  const decoder = new TextDecoder();
  let content = '';
  for await (const chunk of createReadStream(filename, { signal, highWaterMark: 32_768 })) {
    const bytes = chunk as Buffer;
    content += decoder.decode(bytes, { stream: true });
    if (content.length >= TEXT_LIMIT) return content.slice(0, TEXT_LIMIT);
  }
  return (content + decoder.decode()).slice(0, TEXT_LIMIT);
}

function readZipParts(filename: string, pattern: RegExp, maxParts: number, signal: AbortSignal, parse: (name: string, xml: SaxesParser) => () => boolean) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => open(filename, { lazyEntries: true }, (error, zip) => {
    if (!zip || error) { reject(new AppServiceError(422, 'INVALID_DOCUMENT_ZIP', '无法打开 Excel 或 Word 文档')); return; }
    let read = 0;
    let finished = false;
    let current: NodeJS.ReadableStream | undefined;
    const done = (problem?: unknown) => {
      if (finished) return;
      finished = true;
      signal.removeEventListener('abort', onAbort);
      (current as import('node:stream').Readable | undefined)?.destroy();
      zip.close();
      if (problem) reject(problem); else resolve();
    };
    const onAbort = () => done(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) { onAbort(); return; }
    zip.on('error', done);
    zip.on('end', () => done());
    zip.on('entry', (entry) => {
      if (!pattern.test(entry.fileName)) { zip.readEntry(); return; }
      zip.openReadStream(entry, (streamError, stream) => {
        if (!stream || streamError) { done(streamError); return; }
        if (finished) { stream.destroy(); return; }
        current = stream;
        let bytes = 0;
        const parser = new SaxesParser();
        const hasEnough = parse(entry.fileName, parser);
        parser.on('error', done);
        const decoder = new TextDecoder();
        const next = () => {
          if (finished || current !== stream) return;
          current = undefined;
          stream.destroy();
          read++;
          if (read >= maxParts) done(); else zip.readEntry();
        };
        stream.on('data', (part: Buffer) => {
          bytes += part.length;
          if (bytes > 16 * 1024 * 1024) { next(); return; }
          parser.write(decoder.decode(part, { stream: true }));
          if (hasEnough()) next();
        });
        stream.on('end', () => { parser.write(decoder.decode()).close(); next(); });
        stream.on('error', done);
      });
    });
    zip.readEntry();
  }));
}

export async function extractDocument(filename: string, extension: string, signal: AbortSignal) {
  if (['.txt', '.csv', '.md'].includes(extension)) return readTextFile(filename, signal);
  if (extension === '.xls') {
    const code = "const x=require('xlsx');const w=x.readFile(process.argv[1],{sheetRows:500,cellText:false});process.stdout.write(w.SheetNames.slice(0,4).map(n=>x.utils.sheet_to_csv(w.Sheets[n])).join('\\n').slice(0,60000))";
    return runExtractor(process.execPath, ['--max-old-space-size=160', '-e', code, filename], signal, 256 * 1024, path.resolve(__dirname, '../..'));
  }
  let result = '';
  const append = (value: string) => { if (result.length < TEXT_LIMIT) result += value.slice(0, TEXT_LIMIT - result.length); };
  if (extension === '.docx') {
    await readZipParts(filename, /^word\/document\.xml$/, 1, signal, (_name, xml) => {
      let inText = false;
      xml.on('opentag', (tag) => { if (tag.name === 'w:t') inText = true; });
      xml.on('text', (text) => { if (inText) append(text); });
      xml.on('closetag', (tag) => { if (tag.name === 'w:t') inText = false; if (tag.name === 'w:p') append('\n'); });
      return () => result.length >= TEXT_LIMIT;
    });
    return result;
  }
  const strings: string[] = [];
  let stringBytes = 0;
  await readZipParts(filename, /^xl\/sharedStrings\.xml$/, 1, signal, (_name, xml) => {
    let value = '', inText = false;
    xml.on('opentag', (tag) => { if (tag.name === 'si') value = ''; if (tag.name === 't') inText = true; });
    xml.on('text', (text) => { if (inText && value.length < TEXT_LIMIT) value += text.slice(0, TEXT_LIMIT - value.length); });
    xml.on('closetag', (tag) => {
      if (tag.name === 't') inText = false;
      if (tag.name === 'si' && strings.length < 20_000 && stringBytes < 2_000_000) { strings.push(value); stringBytes += value.length; }
    });
    return () => strings.length >= 20_000 || stringBytes >= 2_000_000;
  });
  await readZipParts(filename, /^xl\/worksheets\/sheet\d+\.xml$/, 4, signal, (name, xml) => {
    append(`\n[${path.posix.basename(name)}]\n`);
    let value = '', kind = '', inValue = false;
    xml.on('opentag', (tag) => {
      if (tag.name === 'c') { kind = tag.attributes.t || ''; value = ''; }
      if (tag.name === 'v' || tag.name === 't') inValue = true;
    });
    xml.on('text', (text) => { if (inValue && value.length < TEXT_LIMIT) value += text.slice(0, TEXT_LIMIT - value.length); });
    xml.on('closetag', (tag) => {
      if (tag.name === 'v' || tag.name === 't') inValue = false;
      if (tag.name === 'c' && value) append(`${kind === 's' ? strings[Number(value)] ?? '[超出共享文本读取范围]' : value}\t`);
      if (tag.name === 'row') append('\n');
    });
    return () => result.length >= TEXT_LIMIT;
  });
  return result;
}
