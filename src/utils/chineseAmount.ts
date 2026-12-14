const DIGITS = '零壹贰叁肆伍陆柒捌玖';
const SMALL_UNITS = ['', '拾', '佰', '仟'];
const BIG_UNITS = ['', '万', '亿', '万亿'];

function integerToChinese(value: number): string {
  const digits = String(value);
  let out = '';
  let pendingZero = false;
  let sectionHasValue = false;
  for (let i = 0; i < digits.length; i += 1) {
    const digit = digits.charCodeAt(i) - 48;
    const position = digits.length - 1 - i;
    const small = position % 4;
    const big = (position - small) / 4;
    if (digit === 0) {
      pendingZero = true;
    } else {
      if (pendingZero && out) out += '零';
      pendingZero = false;
      out += DIGITS[digit] + SMALL_UNITS[small];
      sectionHasValue = true;
    }
    if (small === 0) {
      if (sectionHasValue) out += BIG_UNITS[big] ?? '';
      sectionHasValue = false;
    }
  }
  return out;
}

/** 人民币大写金额, e.g. 18858.5 → 壹万捌仟捌佰伍拾捌元伍角整. Display only. */
export function toChineseUppercaseAmount(amount: number): string {
  if (!Number.isFinite(amount)) return '';
  const cents = Math.round(Math.abs(amount) * 100);
  if (cents === 0) return '零元整';
  const yuan = Math.floor(cents / 100);
  const jiao = Math.floor((cents % 100) / 10);
  const fen = cents % 10;
  let text = yuan > 0 ? `${integerToChinese(yuan)}元` : '';
  if (jiao === 0 && fen === 0) {
    text += '整';
  } else {
    if (jiao > 0) text += `${DIGITS[jiao]}角`;
    else if (yuan > 0) text += '零';
    text += fen > 0 ? `${DIGITS[fen]}分` : '整';
  }
  return (amount < 0 ? '负' : '') + text;
}
