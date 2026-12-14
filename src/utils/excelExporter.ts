import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import quoteBanner from '../assets/hikvision-quote-banner.jpg?inline';
import quoteLogo from '../assets/hikvision-quote-logo.png?inline';
import { computeQuoteMetrics, lineSubtotal } from '../domain/quotePricing';
import { customerQuoteLine } from '../domain/quotePlanning';
import {
  CATEGORY_META,
  ExportCustomerOptions,
  QuoteLineItem,
  TAX_CONFIG,
  TaxMode,
  TenantPublicConfig,
} from '../types/quote';

const CURRENCY_FMT = '¥#,##0.00;[Red]-¥#,##0.00;"¥0.00"';
const CUSTOMER_NUM_FMT = '#,##0.00';
const PERCENT_FMT = '0.0%';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFD6D6D0' } },
  left: { style: 'thin', color: { argb: 'FFD6D6D0' } },
  bottom: { style: 'thin', color: { argb: 'FFD6D6D0' } },
  right: { style: 'thin', color: { argb: 'FFD6D6D0' } },
};

const SHEET_GRID_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  left: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  bottom: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  right: { style: 'thin', color: { argb: 'FFBFBFBF' } },
};

function formatDateYYYYMMDD(d = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateTimeFull(d = new Date()): string {
  const datePart = formatDateYYYYMMDD(d);
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${datePart} ${hh}:${mi}:${ss}`;
}

function sanitizeFilename(raw: string): string {
  return raw.replace(/[\\/:*?"<>|]/g, '_').trim() || '项目报价单';
}

/**
 * 根据商品目录条目映射企业真实报价单中的「品牌 / 产品大类 / 商品名称 / 产品名称」
 */
function mapRealTemplateColumns(item: ReturnType<typeof customerQuoteLine>): {
  brand: string;
  majorCategory: string;
  goodsName: string;
  productName: string;
  formattedSpecs: string;
} {
  if (item.isCustom) return {
    brand: '', majorCategory: CATEGORY_META[item.category].label, goodsName: item.name,
    productName: item.model, formattedSpecs: item.specs,
  };
  const upperModel = item.model.trim().toUpperCase();
  const isLocalService =
    upperModel.startsWith('XSY-') ||
    (item.category === 'service' && !upperModel.startsWith('DS-'));

  const brand = isLocalService ? '' : '海康威视';

  let majorCategory = '';
  if (!isLocalService) {
    if (item.category === 'barrier') {
      majorCategory = '停车产品';
    } else if (item.category === 'cctv') {
      if (upperModel.startsWith('DS-3E')) {
        majorCategory = '安防网络';
      } else if (upperModel.startsWith('DS-78') || upperModel.startsWith('DS-79') || upperModel.includes('HDD')) {
        majorCategory = '存储与控制';
      } else {
        majorCategory = '视频监控';
      }
    } else if (item.category === 'access') {
      majorCategory = item.name.includes('闸') ? '人员通道' : '门禁产品';
    } else if (upperModel.startsWith('DS-1LN')) {
      majorCategory = '安防线缆';
    } else {
      majorCategory = CATEGORY_META[item.category]?.label || '安防设备';
    }
  }

  let goodsName = item.name;
  let productName = item.model;

  if (isLocalService) {
    if (upperModel === 'XSY-ENG-STD' || item.name.includes('施工')) {
      goodsName = '施工费';
      productName = item.name;
    } else if (upperModel === 'XSY-SLA-365' || item.name.includes('维保')) {
      goodsName = '维保服务';
      productName = item.name;
    } else {
      goodsName = '工程辅材';
      productName = item.name;
    }
  } else {
    goodsName = item.name.replace(/^海康威视|^海康/, '').trim() || item.name;
    productName = item.model;
  }

  const rawParts = item.specs
    ? item.specs
        .split(/\s*[·•;；]\s*/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const formattedSpecs =
    rawParts.length > 1
      ? rawParts.map((p) => `• ${p}`).join('\n')
      : item.specs || '';

  return {
    brand,
    majorCategory,
    goodsName,
    productName,
    formattedSpecs,
  };
}

function setRichLabelCell(
  cell: ExcelJS.Cell,
  label: string,
  value: string
): void {
  cell.value = {
    richText: [
      {
        font: { name: '微软雅黑', size: 11.5, bold: true, color: { argb: 'FF111315' } },
        text: label,
      },
      {
        font: { name: '微软雅黑', size: 11.5, bold: false, color: { argb: 'FF1F2937' } },
        text: value,
      },
    ],
  };
  cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
}

/**
 * 导出【客户正式报价单 (.xlsx)】
 * 采用企业实际报价模板的横幅、双栏信息、12 列表头及总售价公式。
 * 严格脱敏：严禁包含批发底价、加价系数与毛利字段；可见单元格不出现技术出品方，仅在底层属性静默写入 vendorName
 */
export async function exportCustomerQuoteExcel(params: {
  items: QuoteLineItem[];
  taxMode: TaxMode;
  wipeDiscount: number;
  discountAmount?: number;
  options: ExportCustomerOptions;
  tenant: TenantPublicConfig;
  vendorName: string;
  signal: AbortSignal;
}): Promise<void> {
  const { items, taxMode, wipeDiscount, discountAmount, options, tenant, vendorName, signal } = params;
  const metrics = computeQuoteMetrics(items, taxMode, wipeDiscount, discountAmount);
  const now = new Date();
  const dateStr = formatDateYYYYMMDD(now);
  const dateTimeStr = formatDateTimeFull(now);

  const workbook = new ExcelJS.Workbook();
  workbook.calcProperties.fullCalcOnLoad = true;
  // 隐形归属元数据：静默写入底层文档属性，不在可见单元格展示
  workbook.creator = vendorName;
  workbook.lastModifiedBy = vendorName;
  workbook.created = now;
  workbook.modified = now;

  const sheet = workbook.addWorksheet('产品选型导出配单模板', {
    views: [{ showGridLines: true }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // 12 列宽度（对齐公司实际报价表 A..L 排版比例）
  sheet.columns = [
    { key: 'idx', width: 10 },
    { key: 'brand', width: 10 },
    { key: 'cat', width: 20 },
    { key: 'goodsName', width: 20 },
    { key: 'prodName', width: 30 },
    { key: 'specs', width: 60 },
    { key: 'qty', width: 20 },
    { key: 'unit', width: 20 },
    { key: 'price', width: 20 },
    { key: 'subtotal', width: 20 },
    { key: 'img', width: 20 },
    { key: 'remark', width: 20 },
  ];

  // 两份参考表的第一、二行分别为品牌横幅和标题。
  sheet.mergeCells('A1:L1');
  sheet.getRow(1).height = 103.15;
  const bannerId = workbook.addImage({ base64: quoteBanner, extension: 'jpeg' });
  sheet.addImage(bannerId, {
    tl: { col: 0, row: 0 } as unknown as ExcelJS.Anchor,
    br: { col: 12, row: 1 } as unknown as ExcelJS.Anchor,
    editAs: 'oneCell',
  });
  sheet.mergeCells('A2:L2');
  const titleCell = sheet.getCell('A2');
  titleCell.value = `${options.projectName}${dateStr}报价单【保密文件】`;
  titleCell.font = {
    name: '微软雅黑',
    size: 19,
    bold: true,
    color: { argb: 'FF111315' },
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  sheet.getRow(2).height = 55;
  const badgeId = workbook.addImage({ base64: quoteLogo, extension: 'png' });
  sheet.addImage(badgeId, {
    tl: { col: 11, row: 1.16 } as unknown as ExcelJS.Anchor,
    br: { col: 12, row: 1.96 } as unknown as ExcelJS.Anchor,
    editAs: 'oneCell',
  });

  // 双栏客户与供方资料，左 A–F，右 G–L。
  const effectiveNotes: string[] = [];
  if (options.includeStandardTerms && options.termsText.trim()) {
    effectiveNotes.push(options.termsText.trim());
  }
  if (taxMode !== 'none') {
    effectiveNotes.push(`税率说明：${TAX_CONFIG[taxMode].shortLabel}`);
  }
  const notesSummary = effectiveNotes.join('；');

  const metaPairs: Array<[string, string, string, string]> = [
    ['客户名称：', options.customerName?.trim() || '', '公司名称：', tenant.companyName],
    ['联系人：', options.customerContact?.trim() || '', '联系人：', options.salesName],
    ['联系电话：', options.customerPhone?.trim() || '', '联系电话：', options.salesPhone],
    ['项目名称：', options.projectName, '报价时间：', dateTimeStr],
    [
      '方案特色：',
      options.schemeFeatures?.trim() || '',
      '报价说明：',
      notesSummary,
    ],
  ];

  metaPairs.forEach(([leftLabel, leftVal, rightLabel, rightVal], idx) => {
    const r = 3 + idx;
    sheet.mergeCells(`A${r}:F${r}`);
    sheet.mergeCells(`G${r}:L${r}`);
    const row = sheet.getRow(r);
    const lines = Math.max(Math.ceil(leftVal.length / 50), Math.ceil(rightVal.length / 50));
    row.height = Math.max(21.75, 18 * lines + 4);

    setRichLabelCell(sheet.getCell(`A${r}`), leftLabel, leftVal);
    setRichLabelCell(sheet.getCell(`G${r}`), rightLabel, rightVal);

    for (let c = 1; c <= 12; c++) {
      row.getCell(c).border = SHEET_GRID_BORDER;
    }
  });

  const tableHeaderRowIdx = 8;
  const headers = [
    '序号',
    '品牌',
    '产品大类',
    '商品名称',
    '产品名称',
    '关键参数',
    '数量',
    '单位',
    '单价(元)',
    '总价(元)',
    '产品图片',
    '备注',
  ];
  const headerRow = sheet.getRow(tableHeaderRowIdx);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: '微软雅黑', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC00000' } };
    cell.border = SHEET_GRID_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  headerRow.height = 27;

  const startRow = tableHeaderRowIdx + 1;
  const safeItems: ReturnType<typeof customerQuoteLine>[] =
    items.length > 0
      ? items.map(customerQuoteLine)
      : [
          {
            category: 'barrier',
            model: '-',
            name: '暂无明细项',
            specs: '',
            unit: '项',
            quantity: 0,
            customerUnitPrice: 0,
            isCustom: true,
          },
        ];

  safeItems.forEach((item, index) => {
    const r = startRow + index;
    const row = sheet.getRow(r);
    const mapped = mapRealTemplateColumns(item);
    const subtotal = lineSubtotal(item.customerUnitPrice, item.quantity);

    row.getCell(1).value = index + 1;
    row.getCell(2).value = mapped.brand;
    row.getCell(3).value = mapped.majorCategory;
    row.getCell(4).value = mapped.goodsName;
    row.getCell(5).value = mapped.productName;
    row.getCell(6).value = mapped.formattedSpecs;
    row.getCell(7).value = item.quantity;
    row.getCell(8).value = item.unit;
    row.getCell(9).value = item.customerUnitPrice;
    row.getCell(10).value = {
      formula: `ROUND(I${r}*G${r},2)`,
      result: subtotal,
    };
    row.getCell(12).value = null;

    // 根据关键参数条数自适应行高，既避免文字截断，又保持紧凑美观
    const estimatedSpecLines = mapped.formattedSpecs.split('\n')
      .reduce((lines, part) => lines + Math.max(1, Math.ceil(part.length / 30)), 0);
    row.height = Math.max(45, Math.min(370, estimatedSpecLines * 16 + 14));

    for (let c = 1; c <= 12; c++) {
      const cell = row.getCell(c);
      cell.border = SHEET_GRID_BORDER;
      cell.font = {
        name: '微软雅黑',
        size: 11,
        bold: c === 10,
        color: { argb: 'FF111315' },
      };
      if (index % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
      }
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 6 ? 'left' : 'center',
        wrapText: true,
      };
    }

    row.getCell(7).numFmt = '#,##0';
    row.getCell(9).numFmt = CUSTOMER_NUM_FMT;
    row.getCell(10).numFmt = CUSTOMER_NUM_FMT;
  });

  const endRow = startRow + safeItems.length - 1;
  let cursorRow = endRow + 1;

  // 若启用了增值税（3% / 13%）或商务抹零优惠，在「总售价」栏上方补充清晰的公式调节行
  const hasAdjustments = taxMode !== 'none' || metrics.wipeDiscount > 0 || metrics.discountAmount > 0;
  let subRowIdx = 0;
  let lastAdjustRowIdx = 0;

  if (hasAdjustments) {
    subRowIdx = cursorRow++;
    sheet.mergeCells(`A${subRowIdx}:H${subRowIdx}`);
    sheet.getCell(`I${subRowIdx}`).value = '未税小计';
    sheet.getCell(`J${subRowIdx}`).value = {
      formula: `SUMIF(J${startRow}:J${endRow},">0")`,
      result: metrics.equipmentSubtotal,
    };
    lastAdjustRowIdx = subRowIdx;

    const adjRows: number[] = [subRowIdx];

    if (taxMode !== 'none') {
      const taxRow = cursorRow++;
      sheet.mergeCells(`A${taxRow}:H${taxRow}`);
      sheet.getCell(`I${taxRow}`).value = TAX_CONFIG[taxMode].shortLabel;
      sheet.getCell(`J${taxRow}`).value = {
        formula: `ROUND(J${subRowIdx}*${metrics.taxRate},2)`,
        result: metrics.taxAmount,
      };
      lastAdjustRowIdx = taxRow;
      adjRows.push(taxRow);
    }

    if (metrics.discountAmount > 0) {
      const discountRow = cursorRow++;
      sheet.mergeCells(`A${discountRow}:H${discountRow}`);
      sheet.getCell(`I${discountRow}`).value = '整单优惠';
      sheet.getCell(`J${discountRow}`).value = -metrics.discountAmount;
      lastAdjustRowIdx = discountRow;
      adjRows.push(discountRow);
    }

    if (metrics.wipeDiscount > 0) {
      const wipeRow = cursorRow++;
      sheet.mergeCells(`A${wipeRow}:H${wipeRow}`);
      sheet.getCell(`I${wipeRow}`).value = '优惠抹零';
      sheet.getCell(`J${wipeRow}`).value = -metrics.wipeDiscount;
      lastAdjustRowIdx = wipeRow;
      adjRows.push(wipeRow);
    }

    for (const rIdx of adjRows) {
      const rObj = sheet.getRow(rIdx);
      rObj.height = 24;
      for (let c = 1; c <= 12; c++) {
        const cell = rObj.getCell(c);
        cell.border = SHEET_GRID_BORDER;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F5F5' } };
        cell.font = {
          name: '微软雅黑',
          size: 11,
          bold: c === 9 || c === 10,
          color: { argb: 'FF374151' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
      rObj.getCell(10).numFmt = CUSTOMER_NUM_FMT;
    }
  }

  // ── 底部银灰「总售价」汇总栏（1:1 还原公司报价表底部汇总样式与 SUMIF 公式） ──
  const totalRowIdx = cursorRow;
  sheet.mergeCells(`A${totalRowIdx}:H${totalRowIdx}`);
  sheet.mergeCells(`K${totalRowIdx}:L${totalRowIdx}`);

  const totalRow = sheet.getRow(totalRowIdx);
  totalRow.height = 28;

  sheet.getCell(`A${totalRowIdx}`).value = `注：本报价单由 ${tenant.companyName} 出具（报价有效期 ${options.validDays} 天）`;
  sheet.getCell(`I${totalRowIdx}`).value = '总售价';
  sheet.getCell(`J${totalRowIdx}`).value = hasAdjustments
    ? {
        formula: `SUM(J${subRowIdx}:J${lastAdjustRowIdx})`,
        result: metrics.finalTotal,
      }
    : {
        formula: `SUMIF(J${startRow}:J${endRow},">0")`,
        result: metrics.finalTotal,
      };

  for (let c = 1; c <= 12; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC0C0C0' } };
    cell.border = SHEET_GRID_BORDER;
    if (c <= 8) {
      cell.font = { name: '微软雅黑', size: 10.5, color: { argb: 'FF1F2937' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    } else if (c === 9 || c === 10) {
      cell.font = {
        name: c === 10 ? 'Calibri' : '微软雅黑',
        size: 14,
        bold: true,
        color: { argb: 'FF111315' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  }
  totalRow.getCell(10).numFmt = CUSTOMER_NUM_FMT;

  sheet.pageSetup.printArea = `A1:L${totalRowIdx}`;
  sheet.pageSetup.printTitlesRow = '8:8';

  const buffer = await workbook.xlsx.writeBuffer();
  if (signal.aborted) return;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const fileName = `${sanitizeFilename(options.projectName)}_${dateStr}.xlsx`;
  saveAs(blob, fileName);
}

/**
 * 导出【内部核算底表 (.xlsx)】（仅非隐私模式下可用）
 */
export async function exportInternalAuditExcel(params: {
  projectName: string;
  quoteNo: string;
  globalMarkupPercent: number;
  items: QuoteLineItem[];
  taxMode: TaxMode;
  wipeDiscount: number;
  discountAmount?: number;
  tenant: TenantPublicConfig;
  vendorName: string;
  signal: AbortSignal;
  canDownload: () => boolean;
}): Promise<boolean> {
  const {
    projectName,
    quoteNo,
    globalMarkupPercent,
    items,
    taxMode,
    wipeDiscount,
    discountAmount,
    tenant,
    vendorName,
    signal,
  } = params;
  const metrics = computeQuoteMetrics(items, taxMode, wipeDiscount, discountAmount);
  const dateStr = formatDateYYYYMMDD();
  const redline = tenant.marginRedlinePercent || 8;

  const workbook = new ExcelJS.Workbook();
  // 隐形归属元数据
  workbook.creator = vendorName;
  workbook.lastModifiedBy = vendorName;
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheet = workbook.addWorksheet('内部成本与毛利核算底表', {
    views: [{ showGridLines: true }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1 },
  });

  sheet.columns = [
    { key: 'idx', width: 7 },
    { key: 'cat', width: 12 },
    { key: 'model', width: 20 },
    { key: 'name', width: 34 },
    { key: 'unit', width: 8 },
    { key: 'qty', width: 10 },
    { key: 'cost', width: 15 },
    { key: 'markup', width: 14 },
    { key: 'price', width: 15 },
    { key: 'costSub', width: 17 },
    { key: 'quoteSub', width: 17 },
    { key: 'profit', width: 16 },
    { key: 'margin', width: 14 },
  ];

  sheet.mergeCells('A1:M1');
  const titleCell = sheet.getCell('A1');
  titleCell.value =
    tenant.excelInternalTitle ||
    `${tenant.companyName} — 内部成本与毛利审批核算底表【机密 · 严禁外发客户】`;
  titleCell.font = { name: 'Microsoft YaHei', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E1013' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(1).height = 36;

  sheet.mergeCells('A2:E2');
  sheet.mergeCells('F2:I2');
  sheet.mergeCells('J2:M2');
  sheet.getCell('A2').value = `项目名称：${projectName}`;
  sheet.getCell('F2').value = `单据编号：${quoteNo}   全局基准系数：${globalMarkupPercent}%`;
  sheet.getCell('J2').value = `核算日期：${dateStr}   风控红线标准：毛利率 ≥ ${redline.toFixed(1)}%`;

  const metaRow = sheet.getRow(2);
  metaRow.height = 24;
  metaRow.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF111315' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F3EF' } };
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  });

  const headers = [
    '序号',
    '品类',
    '产品型号',
    '设备名称',
    '单位',
    '数量',
    '批发底价',
    '加价系数',
    '客户单价',
    '成本小计',
    '报价小计',
    '单行毛利',
    '单行毛利率',
  ];
  const headerRow = sheet.getRow(3);
  headerRow.values = headers;
  headerRow.height = 28;
  headerRow.eachCell((cell, colNumber) => {
    cell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: colNumber >= 12 ? 'FF16191E' : 'FF272C35' },
    };
    cell.border = THIN_BORDER;
    cell.alignment = {
      vertical: 'middle',
      horizontal: colNumber >= 6 ? 'right' : colNumber === 4 ? 'left' : 'center',
    };
  });

  const startRow = 4;
  const safeItems: QuoteLineItem[] =
    items.length > 0
      ? items
      : [
          {
            id: 'empty',
            productId: 'empty',
            category: 'barrier',
            model: '-',
            name: '暂无明细项',
            specs: '',
            unit: '项',
            wholesalePrice: 0,
            quantity: 0,
            customerUnitPrice: 0,
            rowMarkupPercent: 100,
            isPriceLocked: false,
          },
        ];

  safeItems.forEach((item, idx) => {
    const r = startRow + idx;
    const row = sheet.getRow(r);
    const costSub = lineSubtotal(item.wholesalePrice, item.quantity);
    const quoteSub = lineSubtotal(item.customerUnitPrice, item.quantity);
    const rowProfit = quoteSub - costSub;
    const rowMargin = quoteSub > 0 ? rowProfit / quoteSub : 0;

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = CATEGORY_META[item.category]?.shortLabel || '设备';
    row.getCell(3).value = item.model;
    row.getCell(4).value = item.isPriceLocked ? `[🔒锁价] ${item.name}` : item.name;
    row.getCell(5).value = item.unit;
    row.getCell(6).value = item.quantity;
    row.getCell(7).value = item.wholesalePrice;
    row.getCell(8).value = {
      formula: `IF(G${r}>0, I${r}/G${r}, 0)`,
      result: item.wholesalePrice > 0 ? item.customerUnitPrice / item.wholesalePrice : 1,
    };
    row.getCell(9).value = item.customerUnitPrice;
    row.getCell(10).value = { formula: `ROUND(F${r}*G${r},2)`, result: costSub };
    row.getCell(11).value = { formula: `ROUND(F${r}*I${r},2)`, result: quoteSub };
    row.getCell(12).value = { formula: `K${r}-J${r}`, result: rowProfit };
    row.getCell(13).value = { formula: `IF(K${r}>0, L${r}/K${r}, 0)`, result: rowMargin };

    row.height = 26;
    const bg = idx % 2 === 0 ? 'FFFFFFFF' : 'FFF7F6F2';
    row.eachCell((cell, colNumber) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = THIN_BORDER;
      cell.font = {
        name: colNumber === 3 || colNumber >= 6 ? 'Consolas' : 'Microsoft YaHei',
        size: 10,
        bold: colNumber >= 11,
        color: {
          argb:
            colNumber === 4 && item.isPriceLocked
              ? 'FF2563EB'
              : colNumber === 13 && rowMargin < redline / 100
              ? 'FFE02020'
              : 'FF111315',
        },
      };
    });

    row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(3).alignment = { vertical: 'middle', horizontal: 'left' };
    row.getCell(4).alignment = { vertical: 'middle', horizontal: 'left' };
    row.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(6).numFmt = '#,##0';
    for (const c of [7, 9, 10, 11, 12]) {
      row.getCell(c).numFmt = CURRENCY_FMT;
      row.getCell(c).alignment = { vertical: 'middle', horizontal: 'right' };
    }
    row.getCell(8).numFmt = PERCENT_FMT;
    row.getCell(8).alignment = { vertical: 'middle', horizontal: 'right' };
    row.getCell(13).numFmt = PERCENT_FMT;
    row.getCell(13).alignment = { vertical: 'middle', horizontal: 'right' };
  });

  const endRow = startRow + safeItems.length - 1;
  const sumRowIdx = endRow + 1;
  const wipeRowIdx = endRow + 2;
  const discountRowIdx = endRow + 3;
  const taxRowIdx = endRow + 4;
  const finalRowIdx = endRow + 5;

  sheet.mergeCells(`A${sumRowIdx}:E${sumRowIdx}`);
  sheet.getCell(`A${sumRowIdx}`).value = '明细汇总（未税）';
  sheet.getCell(`F${sumRowIdx}`).value = {
    formula: `SUM(F${startRow}:F${endRow})`,
    result: metrics.totalQuantity,
  };
  sheet.getCell(`J${sumRowIdx}`).value = {
    formula: `SUM(J${startRow}:J${endRow})`,
    result: metrics.totalWholesaleCost,
  };
  sheet.getCell(`K${sumRowIdx}`).value = {
    formula: `SUM(K${startRow}:K${endRow})`,
    result: metrics.equipmentSubtotal,
  };
  sheet.getCell(`L${sumRowIdx}`).value = {
    formula: `K${sumRowIdx}-J${sumRowIdx}`,
    result: metrics.equipmentSubtotal - metrics.totalWholesaleCost,
  };
  sheet.getCell(`M${sumRowIdx}`).value = {
    formula: `IF(K${sumRowIdx}>0, L${sumRowIdx}/K${sumRowIdx}, 0)`,
    result:
      metrics.equipmentSubtotal > 0
        ? (metrics.equipmentSubtotal - metrics.totalWholesaleCost) / metrics.equipmentSubtotal
        : 0,
  };

  sheet.mergeCells(`A${wipeRowIdx}:I${wipeRowIdx}`);
  sheet.getCell(`A${wipeRowIdx}`).value = '商务优惠抹零（直接冲减未税收入与毛利）';
  sheet.getCell(`K${wipeRowIdx}`).value = metrics.wipeDiscount > 0 ? -metrics.wipeDiscount : 0;
  sheet.getCell(`L${wipeRowIdx}`).value = {
    formula: `K${wipeRowIdx}`,
    result: metrics.wipeDiscount > 0 ? -metrics.wipeDiscount : 0,
  };

  sheet.mergeCells(`A${discountRowIdx}:I${discountRowIdx}`);
  sheet.getCell(`A${discountRowIdx}`).value = '整单优惠';
  sheet.getCell(`K${discountRowIdx}`).value = -metrics.discountAmount;

  sheet.mergeCells(`A${taxRowIdx}:I${taxRowIdx}`);
  sheet.getCell(`A${taxRowIdx}`).value = `代收销项税额（${TAX_CONFIG[taxMode].label}）`;
  sheet.getCell(`K${taxRowIdx}`).value = {
    formula: `ROUND(K${sumRowIdx}*${metrics.taxRate}, 2)`,
    result: metrics.taxAmount,
  };

  for (const rIdx of [sumRowIdx, wipeRowIdx, discountRowIdx, taxRowIdx]) {
    const row = sheet.getRow(rIdx);
    row.height = 24;
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9F9F6' } };
      cell.border = THIN_BORDER;
      cell.font = {
        name: colNumber >= 6 ? 'Consolas' : 'Microsoft YaHei',
        size: 10,
        bold: rIdx === sumRowIdx,
      };
    });
    row.getCell(1).alignment = { vertical: 'middle', horizontal: 'right' };
    row.getCell(6).numFmt = '#,##0';
    for (const c of [10, 11, 12]) {
      row.getCell(c).numFmt = CURRENCY_FMT;
      row.getCell(c).alignment = { vertical: 'middle', horizontal: 'right' };
    }
    row.getCell(13).numFmt = PERCENT_FMT;
  }

  sheet.mergeCells(`A${finalRowIdx}:I${finalRowIdx}`);
  const approver = tenant.redlineApproverTitle || '负责人';
  const riskFlag =
    metrics.profitMarginPercent < redline
      ? `【⚠️ 触及利润红线 · 需报${approver}特批】`
      : metrics.profitMarginPercent < 15
      ? '【低利预警区间】'
      : '【健康毛利区间】';
  sheet.getCell(`A${finalRowIdx}`).value = `最终审批核算 ${riskFlag}（总成本 / 客户含税总价 / 净毛利额 / 综合毛利率）`;
  sheet.getCell(`J${finalRowIdx}`).value = {
    formula: `J${sumRowIdx}`,
    result: metrics.totalWholesaleCost,
  };
  sheet.getCell(`K${finalRowIdx}`).value = {
    formula: `K${sumRowIdx}+K${wipeRowIdx}+K${discountRowIdx}+K${taxRowIdx}`,
    result: metrics.finalTotal,
  };
  sheet.getCell(`L${finalRowIdx}`).value = {
    formula: `MAX(0,K${sumRowIdx}+K${wipeRowIdx}+K${discountRowIdx})-J${sumRowIdx}`,
    result: metrics.estimatedProfit,
  };
  sheet.getCell(`M${finalRowIdx}`).value = {
    formula: `IF((K${sumRowIdx}+K${wipeRowIdx}+K${discountRowIdx})>0, L${finalRowIdx}/(K${sumRowIdx}+K${wipeRowIdx}+K${discountRowIdx}), 0)`,
    result: metrics.profitMarginPercent / 100,
  };

  const finalRow = sheet.getRow(finalRowIdx);
  finalRow.height = 32;
  const marginColor =
    metrics.profitMarginPercent < redline
      ? 'FFE02020'
      : metrics.profitMarginPercent < 15
      ? 'FFD97706'
      : 'FF15803D';

  finalRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F3EF' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF111315' } },
      bottom: { style: 'double', color: { argb: 'FF111315' } },
      left: { style: 'thin', color: { argb: 'FFD6D6D0' } },
      right: { style: 'thin', color: { argb: 'FFD6D6D0' } },
    };
    cell.font = {
      name: colNumber >= 10 ? 'Consolas' : 'Microsoft YaHei',
      size: colNumber >= 10 ? 11.5 : 10.5,
      bold: true,
      color: { argb: colNumber >= 12 ? marginColor : 'FF111315' },
    };
  });
  finalRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'right' };
  for (const c of [10, 11, 12]) {
    finalRow.getCell(c).numFmt = CURRENCY_FMT;
    finalRow.getCell(c).alignment = { vertical: 'middle', horizontal: 'right' };
  }
  finalRow.getCell(13).numFmt = PERCENT_FMT;
  finalRow.getCell(13).alignment = { vertical: 'middle', horizontal: 'right' };

  autoFitMinimumWidths(sheet, [7, 11, 20, 36, 8, 10, 15, 13, 15, 17, 17, 16, 14]);

  const buffer = await workbook.xlsx.writeBuffer();
  if (signal.aborted || !params.canDownload()) return false;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const prefix = sanitizeFilename(tenant.excelFilePrefix || '内部');
  const fileName = `${prefix}内部核算底表_${sanitizeFilename(projectName)}_${dateStr}.xlsx`;
  saveAs(blob, fileName);
  return true;
}

function autoFitMinimumWidths(sheet: ExcelJS.Worksheet, minWidths: number[]): void {
  minWidths.forEach((minW, idx) => {
    const col = sheet.getColumn(idx + 1);
    if (!col.width || col.width < minW) {
      col.width = minW;
    }
  });
}
