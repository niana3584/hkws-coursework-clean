/**
 * Drafting registration brackets — the quiet engineering signature that
 * frames key surfaces like a title block on a technical drawing.
 */
export function CornerMarks({
  tone = 'paper',
  size = 7,
  offset = -1,
}: {
  tone?: 'paper' | 'ink';
  size?: number;
  offset?: number;
}) {
  const color = tone === 'ink' ? 'border-white/[0.16]' : 'border-graphite-900/25';
  const common = `pointer-events-none absolute ${color}`;
  const s = { width: size, height: size };
  return (
    <>
      <span aria-hidden className={`${common} border-l border-t`} style={{ ...s, top: offset, left: offset }} />
      <span aria-hidden className={`${common} border-r border-t`} style={{ ...s, top: offset, right: offset }} />
      <span aria-hidden className={`${common} border-b border-l`} style={{ ...s, bottom: offset, left: offset }} />
      <span aria-hidden className={`${common} border-b border-r`} style={{ ...s, bottom: offset, right: offset }} />
    </>
  );
}
