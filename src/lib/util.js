export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const inr = (n) => 'Rs ' + Number(n).toLocaleString('en-IN');

export function lakh(n) {
  const v = Number(n) / 100000;
  return 'Rs ' + String(Math.round(v * 100) / 100) + ' lakh';
}

export function deviceType() {
  const ua = navigator.userAgent || '';
  if (/iPad|Tablet/i.test(ua)) return 'tablet';
  if (/Mobi|Android|iPhone/i.test(ua)) return 'phone';
  return 'desktop';
}

export function ageBand(age) {
  const a = Number(age);
  if (!a) return 'Unknown';
  if (a <= 20) return '16-20';
  if (a <= 25) return '21-25';
  if (a <= 30) return '26-30';
  if (a <= 40) return '31-40';
  if (a <= 50) return '41-50';
  return '51+';
}
export const AGE_BANDS = ['16-20', '21-25', '26-30', '31-40', '41-50', '51+'];

const esc = (v) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function toCsv(columns, rows) {
  const head = columns.join(',');
  const body = rows.map((r) => columns.map((c) => esc(r[c])).join(','));
  return [head, ...body].join('\r\n');
}
export function download(filename, text) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
