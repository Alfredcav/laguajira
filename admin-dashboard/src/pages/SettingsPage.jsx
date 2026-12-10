import { useState, useEffect } from 'react';
import { Save, Wifi, HardDrive } from 'lucide-react';

export default function SettingsPage({ config, networkUrls, paths, onSaveConfig }) {
  const [form, setForm] = useState({
    businessName: config?.businessName || 'La Guajira',
    subtitle: config?.subtitle || '',
    taxId: config?.taxId || '',
    phone: config?.phone || '',
    address: config?.address || '',
    currencySymbol: config?.currencySymbol || 'CUP',
    currencyPosition: config?.currencyPosition || 'after',
    ticketFormat: config?.ticketFormat || 'ticket80',
    ticketFooter: config?.ticketFooter || '',
    allowNegativeStock: Boolean(config?.allowNegativeStock)
  });

  useEffect(() => {
    if (!config) return;
    setForm({
      businessName: config.businessName || 'La Guajira',
      subtitle: config.subtitle || '',
      taxId: config.taxId || '',
      phone: config.phone || '',
      address: config.address || '',
      currencySymbol: config.currencySymbol || 'CUP',
      currencyPosition: config.currencyPosition || 'after',
      ticketFormat: config.ticketFormat || 'ticket80',
      ticketFooter: config.ticketFooter || '',
      allowNegativeStock: Boolean(config.allowNegativeStock)
    });
  }, [config]);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSaveConfig(form);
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
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-violet-600/20"
          >
            <Save className="h-4 w-4" />
            Guardar configuración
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
            <h3 className="text-sm font-bold">Archivos guardados en el disco duro</h3>
          </div>
          <dl className="space-y-2.5 text-xs">
            {[
              ['Carpeta de datos', paths.dataDir],
              ['Artículos (JSON)', paths.productsFile],
              ['Categorías (JSON)', paths.categoriesFile],
              ['Usuarios (JSON)', paths.usersFile],
              ['Turnos de caja (JSON)', paths.shiftsFile],
              ['Ventas (JSON)', paths.salesFile],
              ['Ventas (Excel CSV)', paths.salesCsvFile],
              ['Movimientos de inventario (JSON)', paths.inventoryLogFile],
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
