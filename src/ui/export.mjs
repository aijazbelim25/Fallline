export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function displayValue(value, unit = '') {
  if (!isFiniteNumber(value)) return 'Unavailable';
  const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(value);
  return unit ? `${formatted} ${unit}` : formatted;
}

export function runToJson(run) {
  if (!run || typeof run !== 'object') throw new TypeError('A run payload is required');
  return `${JSON.stringify(run, null, 2)}\n`;
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' && !Number.isFinite(value)) return '';
  const text = value && typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function runToCsv(run) {
  if (!run || typeof run !== 'object') throw new TypeError('A run payload is required');
  const samples = Array.isArray(run.samples) ? run.samples : [];
  const events = Array.isArray(run.events) ? run.events : [];
  const reserved = ['recordType', 'runId', 'modelVersion', 'status', 'certificate', 'config', 'eventId', 'eventType', 'eventLabel', 'eventDetail', 'eventConstraint', 'eventTime'];
  const columns = [...reserved, ...new Set(samples.flatMap((sample) => Object.keys(sample)).filter((key) => !reserved.includes(key)))];
  const metadata = { runId: run.id ?? null, modelVersion: run.modelVersion ?? null, status: run.status ?? null, certificate: run.certificate ?? null, config: run.config ?? null };
  const records = [
    ...events.map((event) => ({ recordType: 'event', ...metadata, eventId: event.id ?? null, eventType: event.type ?? null, eventLabel: event.label ?? null, eventDetail: event.detail ?? null, eventConstraint: event.constraint ?? null, eventTime: event.t ?? null })),
    ...samples.map((sample) => ({ recordType: 'sample', ...metadata, ...sample })),
  ];
  const lines = [columns, ...records.map((record) => columns.map((key) => record[key]))].map((row) => row.map(csvCell).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

export function downloadName(run, extension) {
  const id = String(run?.id ?? 'run').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'run';
  const ext = extension === 'csv' ? 'csv' : 'json';
  return `fallline-${id}.${ext}`;
}

export function downloadText(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
