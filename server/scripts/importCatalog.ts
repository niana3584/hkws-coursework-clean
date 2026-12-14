import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import sharp from 'sharp';
import * as XLSX from 'xlsx';
import { fromBuffer } from 'yauzl';

const base = path.resolve(__dirname, '..');
const input = path.resolve(process.argv[2] || path.join(base, 'catalog-source'));
const imageRoot = path.resolve(base, '../public/catalog-images');
const dataFile = path.join(base, 'data/catalog.json');
const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false });
type XML = Record<string, any>;
type WorkbookFiles = Map<string, Buffer>;
type Image = { content: Buffer; distance: number; source: string };
type Entry = { source: string; display: string; model: string; name: string; category: string; unit: string; specs: string; price?: number; image?: Image };

const asArray = <T>(items: T | T[] | undefined): T[] => items == null ? [] : Array.isArray(items) ? items : [items];
const clean = (value: unknown) => String(value ?? '').normalize('NFKC').trim();

function productModel(raw: string, name: string) {
  const noStandard = raw.replace(/\(\s*(?:国内标配|标配)\s*\)/gi, '').trim();
  const start = noStandard.search(/\b(?:[A-Z]{2,6}-[A-Z0-9]|ST\d{4,}|WD\d{2,}|EB\d+|HikParking\b)/i);
  if (start < 0) return noStandard.replace(/\s+/g, ' ');
  const prefix = noStandard.slice(0, start);
  const main = noStandard.slice(start).replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ');
  // Keep meaningful variants even when a supplier wrote them before the model.
  const qualifiers = prefix.match(/(?:非\s*POE|无\s*POE|\d+(?:\.\d+)?\s*(?:mm|米)(?!\s*盘位)|(?:黑色|灰色|白色|橘纹绿|香槟金)|(?:左向|右向|左装|右装))/gi) ?? [];
  const undefinedPoe = !/POE/i.test(prefix + main);
  const describedPoe = /(?:非|无)\s*POE/i.test(name) ? '非PoE' : /POE/i.test(name) ? 'PoE' : '';
  const extras = qualifiers.map((value) => value.replace(/\s+/g, '')).filter((value) => !main.toUpperCase().includes(value.toUpperCase()));
  if (undefinedPoe && describedPoe) extras.push(describedPoe);
  return [main, ...extras].join(' ').trim();
}

function categoryOf(raw: string) {
  if (/停车|道闸/.test(raw)) return 'barrier';
  if (/人员通道|门禁|可视对讲/.test(raw)) return 'access';
  if (/摄像机|NVR|硬盘|球机|安防网络|显示器|防爆/.test(raw)) return 'cctv';
  return 'service';
}

function tagsFor(record: Entry) {
  const { model, category, name } = record;
  const value = `${model} ${name}`;
  const tags: string[] = [];
  if (category === 'barrier') {
    if (/^DS-TMG(?:320|323|4AG|4A5|5B0|410)-/i.test(model)) tags.push('barrier-gate');
    if (/^DS-TMC/i.test(model)) tags.push('barrier-camera');
    if (/^DS-TMG03A/i.test(model) && /防砸/.test(value)) tags.push('barrier-radar');
    if (/立柱L1300/i.test(model)) tags.push('barrier-column');
  }
  if (category === 'cctv') {
    if (/^DS-(?:IPC|2CD|2DC|2XE)/i.test(model)) tags.push('cctv-camera');
    if (/^DS-(?:78|79|88)\d{2,3}N/i.test(model)) {
      tags.push('cctv-nvr');
      if (/^DS-\d{2}16N/i.test(model)) tags.push('cctv-nvr-16');
      if (/^DS-\d{2}32N/i.test(model)) tags.push('cctv-nvr-32');
    }
    if (/^(?:ST|WD)\d/i.test(model)) tags.push('cctv-disk');
    if (/PoE交换机/i.test(name)) tags.push('cctv-poe');
  }
  if (category === 'access' && /^DS-K3B300/i.test(model)) tags.push('access-swing');
  if (category === 'access' && /^DS-K1T/i.test(model) && /人脸/.test(name)) tags.push('access-face');
  return tags;
}

function unpack(buffer: Buffer): Promise<WorkbookFiles> {
  return new Promise((resolve, reject) => fromBuffer(buffer, { lazyEntries: true }, (error, zip) => {
    if (error || !zip) { reject(error); return; }
    const files: WorkbookFiles = new Map();
    let bytes = 0;
    zip.on('error', reject);
    zip.on('end', () => resolve(files));
    zip.on('entry', (entry) => {
      bytes += entry.uncompressedSize;
      if (bytes > 128 * 1024 * 1024) { zip.close(); reject(new Error('原版工作簿解压超过 128 MiB')); return; }
      if (!/^xl\/(?:workbook\.xml|_rels\/|worksheets\/|drawings\/|cellimages\.xml|media\/)/i.test(entry.fileName) || entry.fileName.endsWith('/')) { zip.readEntry(); return; }
      zip.openReadStream(entry, (readError, stream) => {
        if (readError || !stream) { zip.close(); reject(readError); return; }
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('error', reject);
        stream.on('end', () => { files.set(entry.fileName, Buffer.concat(chunks)); zip.readEntry(); });
      });
    });
    zip.readEntry();
  }));
}

function xml(files: WorkbookFiles, name: string): XML {
  const value = files.get(name);
  return value ? parser.parse(value.toString('utf8')) : {};
}

function relationships(files: WorkbookFiles, owner: string) {
  const dir = path.posix.dirname(owner);
  const rels = xml(files, path.posix.join(dir, '_rels', `${path.posix.basename(owner)}.rels`));
  return new Map<string, string>(asArray<XML>(rels.Relationships?.Relationship)
    .filter((record) => record['@_TargetMode'] !== 'External')
    .map((record) => [record['@_Id'], record['@_Target'].startsWith('/') ? record['@_Target'].slice(1) : path.posix.normalize(path.posix.join(dir, record['@_Target']))]));
}

function imageAssignments(files: WorkbookFiles, sheetPath: string, imageColumn: number, rows: Set<number>, display: string, audit: string[]) {
  const sheet = xml(files, sheetPath).worksheet;
  const heights = new Map<number, number>();
  for (const row of asArray<XML>(sheet?.sheetData?.row)) {
    if (row['@_ht']) heights.set(Number(row['@_r']) - 1, Number(row['@_ht']) * 12700);
  }
  const defaultHeight = Number(sheet?.sheetFormatPr?.['@_defaultRowHeight'] ?? 15) * 12700;
  const offsets = [0];
  const rowTop = (index: number) => {
    while (offsets.length <= index) offsets.push(offsets[offsets.length - 1] + (heights.get(offsets.length - 1) ?? defaultHeight));
    return offsets[index];
  };
  const sheetLinks = relationships(files, sheetPath);
  const images = new Map<number, Image>();
  for (const drawing of asArray<XML>(sheet?.drawing)) {
    const drawingPath = sheetLinks.get(drawing['@_id']);
    if (!drawingPath) continue;
    const root = xml(files, drawingPath).wsDr;
    const links = relationships(files, drawingPath);
    for (const anchor of [...asArray<XML>(root?.twoCellAnchor), ...asArray<XML>(root?.oneCellAnchor)]) {
      const media = links.get(anchor.pic?.blipFill?.blip?.['@_embed']);
      if (!media || !anchor.from) continue;
      const startRow = Number(anchor.from.row);
      const col = Number(anchor.from.col);
      const endCol = anchor.to ? Number(anchor.to.col) : col;
      if (Math.min(col, endCol) > imageColumn || Math.max(col, endCol) < imageColumn || col !== imageColumn) continue;
      const begin = rowTop(startRow) + Number(anchor.from.rowOff || 0);
      const end = anchor.to ? rowTop(Number(anchor.to.row)) + Number(anchor.to.rowOff || 0) : begin + Number(anchor.ext?.['@_cy'] || 0);
      const center = (begin + end) / 2;
      const row = Array.from(rows).find((index) => rowTop(index) <= center && center < rowTop(index + 1));
      if (row == null) { audit.push(`未落在产品行：${display} ${media} 中心偏移 ${center}`); continue; }
      const content = files.get(media);
      if (!content) { audit.push(`图片资源缺失：${display}:${row + 1} ${media}`); continue; }
      const distance = Math.abs(center - (rowTop(row) + rowTop(row + 1)) / 2);
      const old = images.get(row);
      if (old) audit.push(`同一产品行多个锚点：${display}:${row + 1} ${old.source} / ${media}，按中心最近择优`);
      if (!old || distance < old.distance) images.set(row, { content, distance, source: media });
    }
  }
  return images;
}

function cellImages(files: WorkbookFiles) {
  const result = new Map<string, Image>();
  const file = 'xl/cellimages.xml';
  const links = relationships(files, file);
  const root = xml(files, file).cellImages;
  for (const { pic } of asArray<XML>(root?.cellImage)) {
    const id = pic?.nvPicPr?.cNvPr?.['@_name'];
    const media = links.get(pic?.blipFill?.blip?.['@_embed']);
    const content = media && files.get(media);
    if (id && content) result.set(id, { content, distance: 0, source: media });
  }
  return result;
}

async function main() {
  const all: Entry[] = [];
  const audit: string[] = [];
  const fileNames = (await readdir(input)).filter((name) => /\.xlsx$/i.test(name) && !name.startsWith('~$')).sort();
  if (!fileNames.length) throw new Error('catalog-source 中没有 Excel 文件');
  for (const name of fileNames) {
    const bytes = await readFile(path.join(input, name));
    const files = await unpack(bytes);
    const workbook = XLSX.read(bytes, { type: 'buffer', cellFormula: true });
    const sheets = asArray<XML>(xml(files, 'xl/workbook.xml').workbook?.sheets?.sheet);
    const links = relationships(files, 'xl/workbook.xml');
    const wps = cellImages(files);
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet['!ref']) continue;
      const range = XLSX.utils.decode_range(sheet['!ref']);
      const cell = (row: number, col: number) => sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      const positions = Array.from({ length: range.e.c - range.s.c + 1 }, (_, index) => range.s.c + index);
      let header = -1;
      let labels = new Map<string, number>();
      for (let row = range.s.r; row <= range.e.r; row++) {
        const line = new Map(positions.map((col) => [clean(cell(row, col)?.v).replace(/\s/g, ''), col]));
        if (line.has('序号') && line.has('产品名称') && line.has('产品图片')) { header = row; labels = line; break; }
      }
      if (header < 0) continue;
      const priceColumn = labels.get('批发价') ?? labels.get('批发价(元)') ?? labels.get('单价(元)') ?? labels.get('单价');
      if (priceColumn == null) throw new Error(`${name} ${sheetName} 缺少批发价或单价`);
      const rows = new Set<number>();
      for (let row = header + 1; row <= range.e.r; row++) {
        if (/^\d+(?:\.0+)?$/.test(clean(cell(row, labels.get('序号')!)?.v)) && clean(cell(row, labels.get('产品名称')!)?.v)) rows.add(row);
      }
      const sheetId = sheets.find((record) => record['@_name'] === sheetName)?.['@_id'];
      const sheetPath = links.get(sheetId);
      if (!sheetPath) throw new Error(`${name} 无法定位工作表图片关系`);
      const display = `${name}/${sheetName}`;
      const column = labels.get('产品图片')!;
      const drawing = imageAssignments(files, sheetPath, column, rows, display, audit);
      for (const row of rows) {
        const text = (label: string) => clean(cell(row, labels.get(label) ?? -1)?.v);
        const model = productModel(text('产品名称'), text('商品名称'));
        const rawPrice = clean(cell(row, priceColumn)?.v).replace(/[,￥¥\s]/g, '');
        const price = /^\d+(?:\.\d+)?$/.test(rawPrice) ? Number(rawPrice) : 0;
        const category = categoryOf(text('产品大类'));
        const pictureKey = String(cell(row, column)?.f ?? cell(row, column)?.v ?? '').match(/DISPIMG\s*\(\s*"([^"]+)"/i)?.[1];
        const image = (pictureKey ? wps.get(pictureKey) : undefined) ?? drawing.get(row);
        if (!image) audit.push(`原始行无匹配图片：${display}:${row + 1} ${model}${pictureKey ? `（${pictureKey}）` : ''}`);
        const fallbackUnit = /线缆/.test(text('产品大类')) && /网线/.test(text('商品名称')) ? '箱' : /硬盘|工具|辅材|线缆|磁力锁|按钮/.test(text('产品大类') + text('商品名称')) ? '个' : '台';
        all.push({ source: `${display}:${row + 1}`, display: text('产品名称'), model, name: text('商品名称') || model,
          specs: text('关键参数'), category, unit: text('单位') || fallbackUnit, price: price > 0 ? price : undefined, image });
      }
      audit.push(`输入 ${display}：${rows.size} 个产品行，${Array.from(rows).filter((row) => drawing.has(row) || /DISPIMG/i.test(String(cell(row, column)?.f ?? ''))).length} 行发现图片定位`);
    }
  }

  const groups = new Map<string, Entry[]>();
  for (const row of all) {
    const key = row.model.toUpperCase().replace(/\s+/g, '');
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const staging = `${imageRoot}-${randomUUID()}`;
  await mkdir(staging, { recursive: true });
  const output: object[] = [];
  const missing: string[] = [];
  let duplicateCount = 0;
  let acceptedImages = 0;
  try {
    for (const [key, group] of groups) {
      const priced = group.filter((row) => row.price != null).sort((a, b) => a.price! - b.price!);
      const lowest = priced[0];
      if (group.length > 1) {
        duplicateCount++;
        audit.push(`重复 ${group[0].model}：${group.map((row) => `${row.source} ¥${row.price ?? '无有效价'}`).join(' | ')} → ${lowest ? `¥${lowest.price}` : '跳过'}`);
      }
      if (!lowest) { audit.push(`无有效价，未入库：${group.map((row) => `${row.source} ${row.model}`).join(' | ')}`); continue; }
      const specsRow = group.reduce((best, row) => row.specs.length > best.specs.length ? row : best);
      const slug = lowest.model.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 45) || 'sku';
      const id = `${slug}-${createHash('sha256').update(key).digest('hex').slice(0, 10)}`;
      const candidates = [lowest, ...group.filter((row) => row !== lowest)].flatMap((row) => row.image ? [row.image] : []);
      let image: string | undefined;
      for (const candidate of candidates) {
        try {
          await sharp(candidate.content, { limitInputPixels: 24_000_000 }).rotate().resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
            .flatten({ background: '#ffffff' }).jpeg({ quality: 87 }).toFile(path.join(staging, `${id}.jpg`));
          image = `/catalog-images/${id}.jpg`;
          acceptedImages++;
          break;
        } catch { audit.push(`图片解码失败：${lowest.source} ${lowest.model} ${candidate.source}`); }
      }
      if (!image) missing.push(`${lowest.model} · ${group.map((row) => row.source).join(' / ')}`);
      output.push({ id, category: lowest.category, model: lowest.model, name: lowest.name, specs: specsRow.specs, unit: lowest.unit,
        wholesalePrice: lowest.price, keywords: [...new Set([lowest.model, lowest.name, ...group.map((row) => row.display)])], tags: tagsFor(lowest), image });
    }
    console.log(`原始总行数：${all.length}\n有效价格行：${all.filter((row) => row.price != null).length}\n去重后 SKU 数：${output.length}\n重复型号组：${duplicateCount}\n原始行图片匹配：${all.filter((row) => row.image).length}/${all.length}\nSKU 图片成功匹配：${acceptedImages}/${output.length}`);
    for (const entry of audit) console.log(entry);
    if (missing.length) for (const entry of missing) console.error(`缺失产品图：${entry}`);
    else console.log('缺失产品图：无');
    if (!output.length || missing.length) throw new Error('目录未发布。请核对缺失来源后重新导入。');
    // Publish images first and JSON last; any old public images are removed only after the new catalog is committed.
    await mkdir(imageRoot, { recursive: true });
    const newNames = await readdir(staging);
    for (const image of newNames) await rename(path.join(staging, image), path.join(imageRoot, image));
    const nextDataFile = `${dataFile}.tmp-${randomUUID()}`;
    await writeFile(nextDataFile, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
    try { await rename(nextDataFile, dataFile); } finally { await rm(nextDataFile, { force: true }); }
    const current = new Set(newNames);
    for (const image of await readdir(imageRoot)) if (/^[a-z0-9-]+-[a-f0-9]{10}\.jpg$/.test(image) && !current.has(image)) await rm(path.join(imageRoot, image));
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

main().catch((error: Error) => { console.error(error.message); process.exitCode = 1; });
