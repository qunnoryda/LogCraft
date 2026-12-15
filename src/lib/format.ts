/** Форматирование чисел, размеров, дат и русская плюрализация. */

export type PluralForms = [one: string, few: string, many: string];

export function pluralRu(count: number, forms: PluralForms): string {
  const abs = Math.abs(count);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

export function pluralize(count: number, forms: PluralForms): string {
  return `${formatNumber(count)} ${pluralRu(count, forms)}`;
}

export function formatNumber(value: number): string {
  try {
    return new Intl.NumberFormat('ru-RU').format(value);
  } catch {
    return String(value);
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  if (bytes < 1024) return `${Math.round(bytes)} Б`;
  const units = ['КБ', 'МБ', 'ГБ'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const formatted = value >= 100 ? String(Math.round(value)) : value.toFixed(1).replace('.', ',').replace(/,0$/, '');
  return `${formatted} ${units[unitIndex]}`;
}

export function formatDateTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0 мс';
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} мс`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1).replace('.', ',')} с`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes} мин ${seconds} с`;
}

export function formatTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(
      new Date(timestamp),
    );
  } catch {
    return new Date(timestamp).toLocaleTimeString();
  }
}

/** Обрезает длинное имя файла посередине, сохраняя расширение. */
export function shortenFileName(name: string, maxLength = 46): string {
  if (name.length <= maxLength) return name;
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 && name.length - dot <= 8 ? name.slice(dot) : '';
  const base = ext ? name.slice(0, dot) : name;
  const keep = Math.max(8, maxLength - ext.length - 1);
  return `${base.slice(0, keep)}…${ext}`;
}
