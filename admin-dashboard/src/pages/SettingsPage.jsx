import { useState, useEffect } from 'react';
import { Save, Wifi, HardDrive, Upload, Trash2, Store, Timer, CheckCircle2 } from 'lucide-react';
import { formatMoney, roundCurrency } from '../utils/format';

export default function SettingsPage({ config, networkUrls, paths, onSaveConfig, onUploadImage }) {
  const [form, setForm] = useState({
    businessName: config?.businessName || 'La Guajira',
    subtitle: config?.subtitle || '',
    businessLogo: config?.businessLogo || '',
    taxId: config?.taxId || '',
    phone: config?.phone || '',
    address: config?.address || '',
    currencySymbol: config?.currencySymbol || 'CUP',
    currencyPosition: config?.currencyPosition || 'after',
    ticketFormat: config?.ticketFormat || 'ticket80',
    ticketFooter: config?.ticketFooter || '',
    allowNegativeStock: Boolean(config?.allowNegativeStock),
    billiardHourlyRate: config?.billiardHourlyRate ?? 0
  });
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!config) return;
    setForm({
      businessName: config.businessName || 'La Guajira',
      subtitle: config.subtitle || '',
      businessLogo: config.businessLogo || '',
      taxId: config.taxId || '',
      phone: config.phone || '',
      address: config.address || '',
      currencySymbol: config.currencySymbol || 'CUP',
      currencyPosition: config.currencyPosition || 'after',
      ticketFormat: config.ticketFormat || 'ticket80',
      ticketFooter: config.ticketFooter || '',
      allowNegativeStock: Boolean(config.allowNegativeStock),
      billiardHourlyRate: config.billiardHourlyRate ?? 0
    });
  }, [config]);

  const savedBilliardRate = roundCurrency(Number(config?.billiardHourlyRate || 0));
  const draftBilliardRate = (() => {
    const n = Number(form.billiardHourlyRate);
    return Number.isFinite(n) && n >= 0 ? roundCurrency(n) : 0;
  })();
  const billiardRateDirty = draftBilliardRate !== savedBilliardRate;

  const handleLogoFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadImage) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      setUploadingLogo(true);
      try {
        const url = await onUploadImage(file.name, reader.result);
        setForm((prev) => ({ ...prev, businessLogo: url }));
      } finally {
        setUploadingLogo(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const numericRate = Number(form.billiardHourlyRate);
      await onSaveConfig({
        ...form,
        billiardHourlyRate:
          Number.isFinite(numericRate) && numericRate >= 0 ? Math.round(numericRate * 100) / 100 : 0
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm space-y-4"
      >
        <div>
          <h2 className="text-base font-bold text-slate-900">Datos del negocio y formato de ticket</h2>
          <p className="text-xs text-slate-500">Esta información aparece en los tickets PDF generados</p>
        </div>

        {/* Logo del local */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1">
                {form.businessLogo ? (
                  <img
                    src={form.businessLogo}
                    alt="Logo del local"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <Store className="h-6 w-6 text-slate-400" />
                )}
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">Logo del local</p>
                <p className="text-[11px] text-slate-500">
                  Se muestra en la parte superior del módulo de Mesera. Recuerda guardar cambios.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5 text-violet-600" />
                {uploadingLogo ? 'Subiendo...' : 'Subir logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleLogoFileChange}
                  disabled={uploadingLogo}
                  className="hidden"
                />
              </label>
              {form.businessLogo && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, businessLogo: '' }))}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Quitar
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nombre del negocio</label>
            <input
              type="text"
              required
              maxLength={80}
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Subtítulo / actividad</label>
            <input
              type="text"
              maxLength={80}
              value={form.subtitle}
              onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">NIF / NIT (opcional)</label>
            <input
              type="text"
              maxLength={40}
              value={form.taxId}
              onChange={(e) => setForm({ ...form, taxId: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Teléfono (opcional)</label>
            <input
              type="text"
              maxLength={40}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Dirección (opcional)</label>
          <input
            type="text"
            maxLength={120}
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Moneda</label>
            <input
              type="text"
              maxLength={6}
              value={form.currencySymbol}
              onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Posición</label>
            <select
              value={form.currencyPosition}
              onChange={(e) => setForm({ ...form, currencyPosition: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            >
              <option value="after">Después (150.00 CUP)</option>
              <option value="before">Antes (CUP 150.00)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Tamaño PDF</label>
            <select
              value={form.ticketFormat}
              onChange={(e) => setForm({ ...form, ticketFormat: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            >
              <option value="ticket80">Ticket térmico 80mm</option>
              <option value="a4">Folio A4 completo</option>
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="settings-billiard-hourly-rate"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-800"
            >
              <Timer className="h-4 w-4 text-emerald-600" />
              Precio por hora — Mesa de billar ({form.currencySymbol || 'CUP'})
            </label>
            {savedBilliardRate > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                <CheckCircle2 className="h-3 w-3" />
                Guardado: {formatMoney(savedBilliardRate, { ...config, currencySymbol: form.currencySymbol || config?.currencySymbol })} / hora
              </span>
            ) : (
              <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                Sin tarifa fija (manual)
              </span>
            )}
          </div>

          <input
            id="settings-billiard-hourly-rate"
            type="number"
            min="0"
            step="any"
            value={form.billiardHourlyRate}
            onChange={(e) => setForm({ ...form, billiardHourlyRate: e.target.value })}
            placeholder="0.00"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <p className="text-slate-600">
              La cajera verá esta tarifa y se calculará automáticamente el importe según las horas seleccionadas. Déjalo en 0 para ingreso manual.
            </p>
            {billiardRateDirty && (
              <span className="font-semibold text-amber-700">
                Cambio sin guardar ({formatMoney(draftBilliardRate, { ...config, currencySymbol: form.currencySymbol || config?.currencySymbol })} / hora)
              </span>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Mensaje pie de ticket</label>
          <input
            type="text"
            maxLength={140}
            value={form.ticketFooter}
            onChange={(e) => setForm({ ...form, ticketFooter: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
          />
        </div>

        <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={form.allowNegativeStock}
            onChange={(e) => setForm({ ...form, allowNegativeStock: e.target.checked })}
            className="h-4 w-4 accent-violet-600"
          />
          Permitir vender artículos aunque su stock disponible sea 0
        </label>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-violet-600/20 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Guardando...' : 'Guardar configuración'}
          </button>
        </div>
      </form>

      <div className="lg:col-span-5 space-y-5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-slate-900">
            <Wifi className="h-4 w-4 text-violet-600" />
            <h3 className="text-sm font-bold">Acceso desde tu red local</h3>
          </div>
          <p className="text-xs text-slate-500">
            Abre cualquiera de estas direcciones desde otros equipos, tablets o móviles conectados al mismo Wi-Fi o red local:
          </p>
          <ul className="space-y-1.5">
            {networkUrls.map((url) => (
              <li key={url}>
                <code className="block rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-800">
                  {url}
                </code>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-slate-900">
            <HardDrive className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-bold">Base de datos y archivos locales</h3>
          </div>
          <dl className="space-y-2.5 text-xs">
            {[
              ['Base de datos PostgreSQL', paths.database],
              ['Carpeta de datos / respaldo', paths.dataDir],
              ['Imágenes', paths.imagesDir],
              ['Tickets PDF', paths.ticketsDir]
            ].map(([label, val]) => (
              <div key={label}>
                <dt className="font-semibold text-slate-500">{label}</dt>
                <dd className="mt-0.5">
                  <code className="block break-all rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700">
                    {val || '—'}
                  </code>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
