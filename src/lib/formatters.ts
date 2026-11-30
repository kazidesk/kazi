export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatCountdown(targetMs: number, nowMs = Date.now()): {
  label: string;
  isOverdue: boolean;
  isUrgent: boolean;
} {
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    const agoMins = Math.abs(Math.floor(diff / 60000));
    if (agoMins < 60) return { label: `${agoMins}m overdue`, isOverdue: true, isUrgent: true };
    const agoHrs = Math.floor(agoMins / 60);
    if (agoHrs < 24) return { label: `${agoHrs}h overdue`, isOverdue: true, isUrgent: true };
    const agoDays = Math.floor(agoHrs / 24);
    return { label: `${agoDays}d overdue`, isOverdue: true, isUrgent: true };
  }

  const totalMins = Math.floor(diff / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;

  if (days > 0) {
    return {
      label: `${days}d ${hours}h left`,
      isOverdue: false,
      isUrgent: days <= 2,
    };
  }
  if (hours > 0) {
    return {
      label: `${hours}h ${mins}m left`,
      isOverdue: false,
      isUrgent: true,
    };
  }
  return {
    label: `${Math.max(1, mins)}m left`,
    isOverdue: false,
    isUrgent: true,
  };
}

export function formatTimeClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function formatShortDate(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

/**
 * Strips potentially dangerous elements/attributes from rich-text HTML
 * before storing or rendering inside the Notes editor.
 */
export function sanitizeRichHtml(rawHtml: string): string {
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  const blockedTags = ['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta'];
  blockedTags.forEach((tag) => {
    doc.querySelectorAll(tag).forEach((el) => el.remove());
  });
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.toLowerCase().trim();
      if (name.startsWith('on') || val.startsWith('javascript:')) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}
