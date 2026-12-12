import { useState, useRef, useMemo } from 'react';
import { Search, Pencil, Trash2, ImagePlus, AlertTriangle, RefreshCw } from 'lucide-react';
import Modal from '../components/ui/Modal';
import Badge from '../components/ui/Badge';
import { formatMoney, initialsOf } from '../utils/format';

export default function ProductsPage({
  products,
  categories,
  config,
  onSaveProduct,
  onDeleteProduct,
  onUploadImage,
  onQuickCreateCategory,
  onNotify
}) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('Todas');
  const [editingId, setEditingId] = useState(null);
  const [editingVersion, setEditingVersion] = useState(null);
  const [conflictInfo, setConflictInfo] = useState(null);
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatName, setQuickCatName] = useState('');

  const [form, setForm] = useState({
    producto: '',
    precio: '',
    precioCosto: '',
    categoria: '',
    descripcion: '',
    imagen: '',
    activo: true,
    controlarStock: true,
    stock: '0',
    stockMinimo: '5',
    unidad: 'ud.'
  });

  const fileInputRef = useRef(null);

  const editingProduct = useMemo(
    () => (editingId ? products.find((p) => p.id === editingId) || null : null),
    [products, editingId]
  );

  const resetForm = () => {
    setEditingId(null);
    setEditingVersion(null);
    setConflictInfo(null);
    setForm({
      producto: '',
      precio: '',
      precioCosto: '',
      categoria: '',
      descripcion: '',
      imagen: '',
      activo: true,
      controlarStock: true,
      stock: '0',
      stockMinimo: '5',
      unidad: 'ud.'
    });
  };

  const handleEdit = (p) => {
    setEditingId(p.id);
    setEditingVersion(Number(p.version ?? 1));
    setConflictInfo(null);
    setForm({
      producto: p.producto,
      precio: Number(p.precio).toFixed(2),
      precioCosto: Number(p.precioCosto ?? 0).toFixed(2),
      categoria: p.categoria || '',
      descripcion: p.descripcion || '',
      imagen: p.imagen || '',
      activo: p.activo !== false,
      controlarStock: Boolean(p.controlarStock),
      stock: String(p.stock ?? 0),
      stockMinimo: String(p.stockMinimo ?? 5),
      unidad: p.unidad || 'ud.'
    });
  };

  const handleImageFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify?.('Selecciona una imagen válida (PNG, JPG, WEBP, GIF o SVG).', true);
      return;
    }
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        reader.readAsDataURL(file);
      });
      const url = await onUploadImage(file.name, dataUrl);
      setForm((prev) => ({ ...prev, imagen: url }));
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      producto: form.producto.trim(),
      precio: Number(form.precio),
      precioCosto: form.precioCosto === '' ? '' : Number(form.precioCosto),
      categoria: form.categoria,
      descripcion: form.descripcion.trim(),
      imagen: form.imagen,
      activo: form.activo,
      controlarStock: form.controlarStock,
      stockMinimo: form.controlarStock ? Number(form.stockMinimo || 0) : 0,
      unidad: form.unidad.trim() || 'ud.'
    };
    if (editingId) {
      payload.version = editingVersion ?? 1;
    } else {
      payload.stock = form.controlarStock ? Number(form.stock || 0) : 0;
    }
    const res = await onSaveProduct(editingId, payload);
    if (res === true || res?.ok) {
      resetForm();
    } else if (res?.conflict) {
      setConflictInfo({
        message:
          res.message ||
          'Este producto fue modificado por otro usuario. Actualiza la información antes de guardar',
        currentProduct: res.currentProduct || editingProduct || null
      });
    }
  };

  const handleQuickCatSubmit = async (e) => {
    e.preventDefault();
    if (!quickCatName.trim()) return;
    const created = await onQuickCreateCategory(quickCatName.trim());
    if (created) {
      setForm((prev) => ({ ...prev, categoria: created.nombre }));
      setQuickCatName('');
      setQuickCatOpen(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = catFilter === 'Todas' || p.categoria === catFilter;
      const matchText =
        !q ||
        p.producto.toLowerCase().includes(q) ||
        (p.descripcion || '').toLowerCase().includes(q) ||
        (p.categoria || '').toLowerCase().includes(q);
      return matchCat && matchText;
    });
  }, [products, search, catFilter]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Left Form */}
      <div className="lg:col-span-5 xl:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <h2 className="text-base font-bold text-slate-900">
            {editingId ? 'Editando artículo' : 'Nuevo artículo'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Cancelar
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Nombre del producto <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={form.producto}
              onChange={(e) => setForm({ ...form, producto: e.target.value })}
              placeholder="Ej: Café con leche"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Precio costo ({config?.currencySymbol || 'CUP'}) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={form.precioCosto}
                onChange={(e) => setForm({ ...form, precioCosto: e.target.value })}
                placeholder="0.00"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Precio venta ({config?.currencySymbol || 'CUP'}) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={form.precio}
                onChange={(e) => setForm({ ...form, precio: e.target.value })}
                placeholder="0.00"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Categoría</label>
            <div className="mt-1 flex gap-1.5">
              <select
                value={form.categoria}
                onChange={(e) => setForm({ ...form, categoria: e.target.value })}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm focus:border-violet-500 focus:outline-none"
              >
                <option value="">Sin categoría</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.nombre}>{c.nombre}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setQuickCatOpen(true)}
                title="Crear categoría rápida"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100"
              >
                +
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Descripción</label>
            <textarea
              rows={2}
              maxLength={300}
              value={form.descripcion}
              onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
              placeholder="Describe el artículo, tamaño, ingredientes..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>

          {/* Image Upload */}
          <div>
            <label className="block text-xs font-semibold text-slate-700">Imagen del artículo</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImageFile(file);
                e.target.value = '';
              }}
            />

            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer?.files?.[0];
                if (file) handleImageFile(file);
              }}
              className="mt-1 cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center transition hover:border-violet-400 hover:bg-violet-50/30"
            >
              {form.imagen ? (
                <div className="flex flex-col items-center gap-2">
                  <img
                    src={form.imagen}
                    alt="Vista previa"
                    className="max-h-32 rounded-lg border border-slate-200 bg-white object-contain"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setForm({ ...form, imagen: '' });
                    }}
                    className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    Quitar imagen
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1 text-slate-500">
                  <ImagePlus className="h-7 w-7 text-slate-400" />
                  <p className="text-xs font-medium">
                    Arrastra una imagen o <span className="font-bold text-violet-700 underline">selecciónala</span>
                  </p>
                  <p className="text-[11px] text-slate-400">Se guarda en tu carpeta local</p>
                </div>
              )}
            </div>
          </div>

          {/* Inventory fields */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.controlarStock}
                onChange={(e) => setForm({ ...form, controlarStock: e.target.checked })}
                className="h-4 w-4 accent-violet-600"
              />
              Controlar inventario / stock
            </label>

            {form.controlarStock && (
              editingId ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
                    <span className="font-semibold text-slate-600">Stock actual (solo lectura)</span>
                    <span className="font-bold text-slate-900">
                      {editingProduct ? editingProduct.stock : form.stock} {form.unidad || 'ud.'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    El stock no se modifica al editar el artículo; usa la sección Inventario para hacer ajustes.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">Mínimo</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={form.stockMinimo}
                        onChange={(e) => setForm({ ...form, stockMinimo: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-violet-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">Unidad</label>
                      <input
                        type="text"
                        maxLength={12}
                        value={form.unidad}
                        onChange={(e) => setForm({ ...form, unidad: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-violet-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">Stock inicial</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={form.stock}
                      onChange={(e) => setForm({ ...form, stock: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">Mínimo</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={form.stockMinimo}
                      onChange={(e) => setForm({ ...form, stockMinimo: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">Unidad</label>
                    <input
                      type="text"
                      maxLength={12}
                      value={form.unidad}
                      onChange={(e) => setForm({ ...form, unidad: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                </div>
              )
            )}
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.activo}
              onChange={(e) => setForm({ ...form, activo: e.target.checked })}
              className="h-4 w-4 accent-violet-600"
            />
            Mostrar en la pantalla de Caja (TPV)
          </label>

          {editingId &&
            (conflictInfo ||
              (editingProduct &&
                editingVersion !== null &&
                Number(editingProduct.version ?? 1) !== Number(editingVersion))) && (() => {
              const latestProduct = conflictInfo?.currentProduct || editingProduct;
              return (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div className="space-y-1">
                      <p className="font-semibold">
                        {conflictInfo?.message ||
                          'Este producto fue modificado por otro usuario. Actualiza la información antes de guardar'}
                      </p>
                      {latestProduct && (
                        <p className="text-[11px] text-amber-800">
                          Versión actual v{latestProduct.version ?? 1}:{' '}
                          <span className="font-semibold">{latestProduct.producto}</span> · Venta{' '}
                          {formatMoney(latestProduct.precio, config)} · Costo{' '}
                          {formatMoney(latestProduct.precioCosto ?? 0, config)}
                        </p>
                      )}
                    </div>
                  </div>
                  {latestProduct && (
                    <button
                      type="button"
                      onClick={() => handleEdit(latestProduct)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Recargar datos actuales
                    </button>
                  )}
                </div>
              );
            })()}

          <button
            type="submit"
            className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-violet-600/20 transition hover:opacity-95"
          >
            {editingId ? 'Actualizar artículo' : 'Guardar artículo'}
          </button>
        </form>
      </div>

      {/* Right Catalog List */}
      <div className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Catálogo de artículos ({products.length})
            </h2>
            <p className="text-xs text-slate-500">Guardados automáticamente en tu disco duro</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar artículos..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-violet-500 focus:outline-none"
          >
            <option value="Todas">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c.id} value={c.nombre}>{c.nombre}</option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-400">
            No hay artículos para mostrar. Crea uno usando el formulario.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {filtered.map((p) => (
              <div
                key={p.id}
                className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 transition hover:border-violet-300 hover:bg-white"
              >
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-400">
                  {p.imagen ? (
                    <img src={p.imagen} alt={p.producto} className="h-full w-full object-cover" />
                  ) : (
                    initialsOf(p.producto)
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-bold text-slate-900">{p.producto}</h3>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                    <span className="font-extrabold text-violet-700">
                      Venta: {formatMoney(p.precio, config)}
                    </span>
                    <span className="font-semibold text-slate-500">
                      Costo: {formatMoney(p.precioCosto ?? 0, config)}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                    {p.descripcion || 'Sin descripción'}
                  </p>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {p.categoria && <Badge variant="purple">{p.categoria}</Badge>}
                    {p.controlarStock ? (
                      <Badge variant={p.stock <= 0 ? 'red' : p.stock <= (p.stockMinimo ?? 5) ? 'amber' : 'green'}>
                        Stock: {p.stock} {p.unidad || 'ud.'}
                      </Badge>
                    ) : (
                      <Badge variant="gray">Sin control</Badge>
                    )}
                    {p.activo === false && <Badge variant="red">Oculto</Badge>}
                  </div>

                  {/* SOLO Editar y Eliminar (sin botón Duplicar) */}
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleEdit(p)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Pencil className="h-3 w-3" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProduct(p)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Eliminar
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick Create Category Modal */}
      <Modal
        open={quickCatOpen}
        onClose={() => setQuickCatOpen(false)}
        title="Nueva categoría"
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleQuickCatSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nombre</label>
            <input
              type="text"
              required
              maxLength={40}
              autoFocus
              value={quickCatName}
              onChange={(e) => setQuickCatName(e.target.value)}
              placeholder="Ej: Bebidas, Postres..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuickCatOpen(false)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              Crear categoría
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
