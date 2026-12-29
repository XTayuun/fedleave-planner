// Shared formatting & HTML escaping utilities

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function fmtHrs(n, decimals = 1) {
  const val = Number(n) || 0;
  return val.toLocaleString('en-US', {
    minimumFractionDigits: Math.abs(val % 1) < 0.001 ? 0 : decimals,
    maximumFractionDigits: decimals
  });
}

export function fmtHrsFixed(n) {
  return (Number(n) || 0).toFixed(2);
}

export function fmtMoney(n, decimals = 2) {
  const val = Number(n) || 0;
  const sign = val < 0 ? '-' : '';
  return `${sign}$${Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
}

export function fmtPct(n, decimals = 2) {
  return `${(Number(n) || 0).toFixed(decimals)}%`;
}

export function fmtSignedMoney(n) {
  const val = Number(n) || 0;
  if (Math.abs(val) < 0.005) return '$0.00';
  return `${val > 0 ? '+' : '-'}$${Math.abs(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function triggerDownload(filename, content, mimeType) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
