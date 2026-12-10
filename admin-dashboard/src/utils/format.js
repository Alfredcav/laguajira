export function roundCurrency(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export function formatMoney(amount, config) {
  const val = Number(amount || 0).toFixed(2);
  const sym = config?.currencySymbol || 'CUP';
  return config?.currencyPosition === 'before' ? `${sym} ${val}` : `${val} ${sym}`;
}

export function formatDateEs(iso) {
  try {
    return new Date(iso).toLocaleString('es-ES', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return String(iso || '');
  }
}

export function initialsOf(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';
}

export function buildSalesSeries(sales, period = 'weekly') {
  const now = new Date();

  if (period === 'weekly') {
    const dayLabels = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const buckets = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      buckets.push({
        key,
        label: dayLabels[d.getDay()],
        revenue: 0,
        orders: 0
      });
    }
    const byKey = new Map(buckets.map((b) => [b.key, b]));
    for (const s of sales) {
      const d = new Date(s.fecha);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const bucket = byKey.get(key);
      if (bucket) {
        bucket.revenue = roundCurrency(bucket.revenue + Number(s.total || 0));
        bucket.orders += 1;
      }
    }
    return buckets;
  }

  // Monthly: last 6 months up to current month (or 12 months of current year)
  const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const buckets = [];
  for (let offset = 11; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    buckets.push({
      key,
      label: monthNames[d.getMonth()],
      revenue: 0,
      orders: 0
    });
  }
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  for (const s of sales) {
    const d = new Date(s.fecha);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const bucket = byKey.get(key);
    if (bucket) {
      bucket.revenue = roundCurrency(bucket.revenue + Number(s.total || 0));
      bucket.orders += 1;
    }
  }
  return buckets;
}

export function formatElapsedDuration(startIso, nowMs = Date.now()) {
  const startMs = new Date(startIso).getTime();
  if (!Number.isFinite(startMs)) return '00:00:00';
  const totalSeconds = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}
