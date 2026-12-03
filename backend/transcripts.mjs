export function searchKey(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function timestamp(value) {
  const match = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(value);
  return match ? Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000 : NaN;
}

export function parseCaptions(content) {
  const cues = [];
  for (const block of content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n[ \t]*\n+/)) {
    const lines = block.split('\n');
    if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0])) continue;
    const timing = lines.findIndex((line) => line.includes('-->'));
    if (timing < 0) continue;
    const match = /^(\S+)\s+-->\s+(\S+)(?:\s.*)?$/.exec(lines[timing].trim());
    const start = match ? timestamp(match[1]) : NaN;
    const end = match ? timestamp(match[2]) : NaN;
    const text = lines.slice(timing + 1).join(' ').replace(/<[^>]*>/g, '').trim();
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || end > 86400 || !text) {
      throw new Error('Revise os horários e o texto da legenda VTT ou SRT.');
    }
    cues.push({ start, end, text });
  }
  if (!cues.length || cues.length > 5000) throw new Error('Use uma legenda VTT ou SRT com 1 a 5.000 trechos.');
  return cues.sort((first, second) => first.start - second.start);
}

export function transcriptMatch(text, cues, term) {
  const cue = cues.find((item) => searchKey(item.text).includes(term));
  const content = cue?.text || text.replace(/\s+/g, ' ').trim();
  const index = searchKey(content).indexOf(term);
  if (index < 0) return null;
  const start = Math.max(0, index - 45);
  const end = Math.min(content.length, index + term.length + 85);
  return {
    text: (start ? '…' : '') + content.slice(start, end) + (end < content.length ? '…' : ''),
    time: cue?.start ?? null,
  };
}
