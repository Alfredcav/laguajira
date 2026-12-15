import { useMemo, useState, useRef } from 'react';
import {
  ChefHat,
  Plus,
  Trash2,
  Pencil,
  Search,
  ImagePlus,
  Calculator,
  Check
} from 'lucide-react';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import { formatMoney, initialsOf, roundCurrency } from '../utils/format';

const WEIGHT_TO_GRAMS = {
  g: 1,
  kg: 1000,
  libra: 453.592
};

const ALL_UNIT_OPTIONS = [
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'g' },
  { value: 'libra', label: 'libra' },
  { value: 'ml', label: 'ml' },
  { value: 'ud.', label: 'ud.' }
];

function getCompatibleUnits(stockUnit) {
  const u = String(stockUnit || 'kg').trim().toLowerCase();
  if (u === 'ml') return ALL_UNIT_OPTIONS.filter((o) => o.value === 'ml');
  if (u === 'ud.' || u === 'ud' || u === 'unidad' || u === 'unidades') {
    return ALL_UNIT_OPTIONS.filter((o) => o.value === 'ud.');
  }
  if (WEIGHT_TO_GRAMS[u]) return ALL_UNIT_OPTIONS.filter((o) => Boolean(WEIGHT_TO_GRAMS[o.value]));
  return ALL_UNIT_OPTIONS;
}

function getAutoFactor(recipeUnit, stockUnit) {
  const from = String(recipeUnit || '').trim().toLowerCase();
  const to = String(stockUnit || '').trim().toLowerCase();
  if (!from || !to || from === to) return 1;
  if (WEIGHT_TO_GRAMS[from] && WEIGHT_TO_GRAMS[to]) {
    return Math.round(((WEIGHT_TO_GRAMS[from] / WEIGHT_TO_GRAMS[to]) + Number.EPSILON) * 1e6) / 1e6;
  }
  return 1;
}

const EMPTY_FORM = {
  codigo: '',
  nombre: '',
  categoria: '',
  descripcion: '',
  imagen: '',
  unidadMedida: 'ud.',
  rendimientoReceta: '1',
  precioVenta: '',
  costeProduccion: '',
  requiereCocina: true,
  destinoKds: 'cocina',
  disponibleTpv: true,
  disponibleRestaurante: true,
  activo: true,
  ingredientes: []
};

export default function ElaborationProductsPage({
  elaboratedProducts = [],
  elaborationIngredients = [],
  elaborationCategories = [],
  categories = [],
  config,
  canEdit = true,
  onSaveElaborated,
  onDeleteElaborated,
  onUploadImage,
  onNotify
}) {
  const [editingId, setEditingId] = useState(null);
  const [editingVersion, setEditingVersion] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  // Modal selector de insumos
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerCategory, setPickerCategory] = useState('all');
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerQuantities, setPickerQuantities] = useState({});
  const [pickerUnits, setPickerUnits] = useState({});

  const ingById = useMemo(
    () => new Map(elaborationIngredients.map((i) => [i.id, i])),
    [elaborationIngredients]
  );

  const recipeCostSummary = useMemo(() => {
    const yieldNum = Math.max(0.001, Number(form.rendimientoReceta) || 1);
    let batchCost = 0;
    for (const ing of form.ingredientes) {
      const stockIng = ingById.get(ing.ingredientId);
      const qty = Number(ing.cantidad) || 0;
      const stockUnit = stockIng?.unidadMedida || ing.unidadMedida || 'kg';
      const factor = getAutoFactor(ing.unidadMedida || stockUnit, stockUnit);
      const unitCost = Number(stockIng?.precioCosto || 0);
      batchCost += qty * factor * unitCost;
    }
    const unitCost =
      form.ingredientes.length > 0
        ? roundCurrency(batchCost / yieldNum)
        : roundCurrency(Number(form.costeProduccion || 0));
    const sellPrice = roundCurrency(Number(form.precioVenta || 0));
    const margin = roundCurrency(sellPrice - unitCost);
    return {
      batchCost: roundCurrency(batchCost),
      unitCost,
      margin
    };
  }, [form.ingredientes, form.rendimientoReceta, form.costeProduccion, form.precioVenta, ingById]);

  const resetForm = () => {
    setEditingId(null);
    setEditingVersion(null);
    setForm(EMPTY_FORM);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleEdit = (item) => {
    setEditingId(item.id);
    setEditingVersion(item.version ?? 1);
    setForm({
      codigo: item.codigo || '',
      nombre: item.nombre || '',
      categoria: item.categoria || '',
      descripcion: item.descripcion || '',
      imagen: item.imagen || '',
      unidadMedida: item.unidadMedida || 'ud.',
      rendimientoReceta: String(item.rendimientoReceta ?? 1),
      precioVenta: String(item.precioVenta ?? 0),
      costeProduccion: String(item.costeProduccion ?? 0),
      requiereCocina: item.requiereCocina !== false,
      destinoKds: item.destinoKds === 'bar' ? 'bar' : 'cocina',
      disponibleTpv: item.disponibleTpv !== false,
      disponibleRestaurante: item.disponibleRestaurante !== false,
      activo: item.activo !== false,
      ingredientes: (item.ingredientes || []).map((ing) => ({
        ingredientId: ing.ingredientId,
        cantidad: String(ing.cantidad),
        unidadMedida: ing.unidadMedida || ing.ingredienteUnidad || 'kg',
        factorConversion: String(ing.factorConversion ?? 1),
        notas: ing.notas || ''
      }))
    });
  };

  const usedIngredientIds = useMemo(
    () => new Set(form.ingredientes.map((i) => i.ingredientId)),
    [form.ingredientes]
  );

  const pickerCategoryOptions = useMemo(() => {
    const map = new Map();
    for (const c of elaborationCategories) {
      const name = String(c?.nombre || '').trim();
      if (name) map.set(name.toLowerCase(), { nombre: name, imagen: c.imagen || '' });
    }
    let hasUncategorized = false;
    for (const ing of elaborationIngredients) {
      if (ing.activo === false) continue;
      const name = String(ing.categoria || '').trim();
      if (!name) {
        hasUncategorized = true;
      } else if (!map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), { nombre: name, imagen: '' });
      }
    }
    const list = Array.from(map.values()).sort((a, b) =>
      a.nombre.localeCompare(b.nombre, 'es')
    );
    return { list, hasUncategorized };
  }, [elaborationCategories, elaborationIngredients]);

  const filteredPickerIngredients = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return elaborationIngredients.filter((ing) => {
      if (ing.activo === false) return false;
      const ingCat = String(ing.categoria || '').trim();
      const matchCat =
        pickerCategory === 'all' ||
        (pickerCategory === '__none__'
          ? ingCat === ''
          : ingCat.toLowerCase() === pickerCategory.toLowerCase());
      const matchText =
        !q ||
        ing.nombre.toLowerCase().includes(q) ||
        (ing.codigo || '').toLowerCase().includes(q) ||
        ingCat.toLowerCase().includes(q);
      return matchCat && matchText;
    });
  }, [elaborationIngredients, pickerCategory, pickerSearch]);

  const openIngredientPicker = () => {
    setPickerCategory('all');
    setPickerSearch('');
    setPickerQuantities({});
    setPickerUnits({});
    setPickerOpen(true);
  };

  const handleSelectIngredientFromPicker = (ingredient) => {
    if (!ingredient || usedIngredientIds.has(ingredient.id)) return;
    const rawQty = pickerQuantities[ingredient.id];
    const parsedQty = Number(rawQty);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      onNotify?.(`Ingresa una cantidad mayor que 0 para "${ingredient.nombre}".`, true);
      return;
    }
    const stockUnit = ingredient.unidadMedida || 'kg';
    const compatible = getCompatibleUnits(stockUnit);
    const chosenUnit = compatible.some((u) => u.value === pickerUnits[ingredient.id])
      ? pickerUnits[ingredient.id]
      : stockUnit;
    const factor = getAutoFactor(chosenUnit, stockUnit);
    setForm((prev) => ({
      ...prev,
      ingredientes: [
        ...prev.ingredientes,
        {
          ingredientId: ingredient.id,
          cantidad: String(parsedQty),
          unidadMedida: chosenUnit,
          factorConversion: String(factor),
          notas: ''
        }
      ]
    }));
  };

  const handleRemoveIngredientById = (ingredientId) => {
    setForm((prev) => ({
      ...prev,
      ingredientes: prev.ingredientes.filter((row) => row.ingredientId !== ingredientId)
    }));
  };

  const updateIngredientRow = (index, patch) => {
    setForm((prev) => ({
      ...prev,
      ingredientes: prev.ingredientes.map((row, i) => (i === index ? { ...row, ...patch } : row))
    }));
  };

  const removeIngredientRow = (index) => {
    setForm((prev) => ({
      ...prev,
      ingredientes: prev.ingredientes.filter((_, i) => i !== index)
    }));
  };

  const handleImageFile = async (file) => {
    if (!file || !onUploadImage) return;
    if (!file.type.startsWith('image/')) {
      onNotify?.('Selecciona una imagen válida (PNG, JPG, WEBP, GIF o SVG).', true);
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        reader.readAsDataURL(file);
      });
      const url = await onUploadImage(file.name, dataUrl);
      if (url) setForm((prev) => ({ ...prev, imagen: url }));
    } catch (err) {
      onNotify?.(err.message || 'No se pudo subir la foto.', true);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      const payload = {
        codigo: form.codigo.trim(),
        nombre: form.nombre.trim(),
        categoria: form.categoria.trim(),
        descripcion: form.descripcion.trim(),
        imagen: form.imagen,
        unidadMedida: form.unidadMedida.trim() || 'ud.',
        rendimientoReceta: Number(form.rendimientoReceta) || 1,
        precioVenta: Number(form.precioVenta) || 0,
        costeProduccion:
          form.ingredientes.length > 0
            ? recipeCostSummary.unitCost
            : Number(form.costeProduccion) || 0,
        requiereCocina: form.requiereCocina,
        destinoKds: form.destinoKds === 'bar' ? 'bar' : 'cocina',
        disponibleTpv: form.disponibleTpv,
        disponibleRestaurante: form.disponibleRestaurante,
        activo: form.activo,
        ingredientes: form.ingredientes.map((i) => {
          const stockIng = ingById.get(i.ingredientId);
          const stockUnit = stockIng?.unidadMedida || i.unidadMedida || 'kg';
          const recipeUnit = i.unidadMedida || stockUnit;
          const factor = getAutoFactor(recipeUnit, stockUnit);
          return {
            ingredientId: i.ingredientId,
            cantidad: Number(i.cantidad),
            unidadMedida: recipeUnit,
            factorConversion: factor,
            notas: i.notas.trim()
          };
        }),
        ...(editingId ? { version: editingVersion } : {})
      };
      const ok = await onSaveElaborated(editingId, payload);
      if (ok) resetForm();
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return elaboratedProducts.filter((p) => {
      if (!q) return true;
      return (
        p.nombre.toLowerCase().includes(q) ||
        p.codigo.toLowerCase().includes(q) ||
        (p.categoria || '').toLowerCase().includes(q)
      );
    });
  }, [elaboratedProducts, search]);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
      {canEdit && (
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <ChefHat className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {editingId ? 'Editar producto elaborado' : 'Nuevo producto elaborado'}
                </h2>
                <p className="text-xs text-slate-500">
                  Descuenta automáticamente los insumos del Inventario de Elaboración al venderse
                </p>
              </div>
            </div>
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Nombre *</label>
              <input
                type="text"
                required
                value={form.nombre}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                placeholder="Ej: Arroz con pollo, Pizza napolitana..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Código</label>
              <input
                type="text"
                value={form.codigo}
                onChange={(e) => setForm({ ...form, codigo: e.target.value })}
                placeholder="Automático (ELAB-...)"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Categoría</label>
              <select
                value={form.categoria}
                onChange={(e) => setForm({ ...form, categoria: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-violet-500 focus:outline-none"
              >
                <option value="">Sin categoría</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.nombre}>
                    {c.nombre}
                  </option>
                ))}
                {form.categoria &&
                  !categories.some(
                    (c) => c.nombre.toLowerCase() === form.categoria.trim().toLowerCase()
                  ) && <option value={form.categoria}>{form.categoria}</option>}
              </select>
              {categories.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Crea categorías en <strong>Elaboración → Cat. Recetas</strong>.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Precio de venta ({config?.currencySymbol || 'CUP'}) *
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.precioVenta}
                onChange={(e) => setForm({ ...form, precioVenta: e.target.value })}
                placeholder="0.00"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Rendimiento de la receta
              </label>
              <input
                type="number"
                min="0.001"
                step="any"
                value={form.rendimientoReceta}
                onChange={(e) => setForm({ ...form, rendimientoReceta: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Foto del producto (opcional)
              </label>
              <div
                onClick={() => !uploading && fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleImageFile(file);
                }}
                className="mt-1 cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center transition hover:border-violet-400 hover:bg-violet-50/30"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageFile(e.target.files?.[0])}
                />
                {form.imagen ? (
                  <div className="flex flex-col items-center gap-2">
                    <img
                      src={form.imagen}
                      alt="Vista previa del producto"
                      className="max-h-32 rounded-lg border border-slate-200 bg-white object-contain"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {uploading ? 'Subiendo...' : 'Subir otra foto'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setForm((prev) => ({ ...prev, imagen: '' }));
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        Quitar foto
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1 text-slate-500">
                    <ImagePlus className="h-7 w-7 text-slate-400" />
                    <p className="text-xs font-medium">
                      {uploading ? (
                        'Subiendo foto...'
                      ) : (
                        <>
                          Arrastra una foto o{' '}
                          <span className="font-bold text-violet-700 underline">súbela aquí</span>
                        </>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Se guardará como foto del nuevo producto elaborado
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Descripción</label>
              <input
                type="text"
                value={form.descripcion}
                onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                placeholder="Detalles del plato..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl bg-slate-50 p-3 text-xs">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Pantalla KDS de destino *
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {[
                  { id: 'cocina', label: 'Cocina (KDS)', activeClass: 'bg-amber-500 text-white border-amber-500' },
                  { id: 'bar', label: 'Bar (KDS)', activeClass: 'bg-fuchsia-600 text-white border-fuchsia-600' },
                  { id: 'none', label: 'Sin KDS', activeClass: 'bg-slate-700 text-white border-slate-700' }
                ].map((opt) => {
                  const currentVal = !form.requiereCocina ? 'none' : form.destinoKds === 'bar' ? 'bar' : 'cocina';
                  const active = currentVal === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (opt.id === 'none') {
                          setForm((prev) => ({ ...prev, requiereCocina: false }));
                        } else {
                          setForm((prev) => ({
                            ...prev,
                            requiereCocina: true,
                            destinoKds: opt.id
                          }));
                        }
                      }}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                        active
                          ? `${opt.activeClass} shadow-xs`
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Cuando el camarero seleccione este producto, se enviará automáticamente a la pantalla KDS elegida.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-2">
              <label className="flex items-center gap-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.disponibleRestaurante}
                  onChange={(e) => setForm({ ...form, disponibleRestaurante: e.target.checked })}
                  className="rounded border-slate-300 text-violet-600"
                />
                Mesas
              </label>
              <label className="flex items-center gap-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.disponibleTpv}
                  onChange={(e) => setForm({ ...form, disponibleTpv: e.target.checked })}
                  className="rounded border-slate-300 text-violet-600"
                />
                Caja TPV
              </label>
              <label className="flex items-center gap-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.activo}
                  onChange={(e) => setForm({ ...form, activo: e.target.checked })}
                  className="rounded border-slate-300 text-violet-600"
                />
                Activo
              </label>
            </div>
          </div>

          {/* Receta usando exclusivamente el Inventario de Elaboración */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Receta (Insumos del Inventario de Elaboración)
                </p>
                <p className="text-[11px] text-slate-500">
                  Elige el insumo, la cantidad y la unidad (kg, g, libra, ml o ud.); la conversión al stock se calcula sola.
                </p>
              </div>
              <button
                type="button"
                disabled={elaborationIngredients.length === 0}
                onClick={openIngredientPicker}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Añadir insumo
              </button>
            </div>

            {elaborationIngredients.length === 0 ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2.5 text-center text-xs font-medium text-amber-800">
                Primero agrega materias primas en <strong>Elaboración → Inv. Elaboración</strong> para poder armar recetas.
              </p>
            ) : form.ingredientes.length === 0 ? (
              <p className="py-3 text-center text-xs text-slate-400">
                Sin insumos asignados aún. Pulsa &ldquo;+ Añadir insumo&rdquo; para buscar y seleccionar ingredientes.
              </p>
            ) : (
              <div className="space-y-2">
                {form.ingredientes.map((row, idx) => {
                  const stockIng = ingById.get(row.ingredientId);
                  const stockUnit = stockIng?.unidadMedida || 'kg';
                  const compatibleUnits = getCompatibleUnits(stockUnit);
                  const currentUnit = compatibleUnits.some((u) => u.value === row.unidadMedida)
                    ? row.unidadMedida
                    : stockUnit;
                  const factor = getAutoFactor(currentUnit, stockUnit);
                  const qtyNum = Number(row.cantidad) || 0;
                  const stockDeducted = Math.round(((qtyNum * factor) + Number.EPSILON) * 1000) / 1000;
                  const lineCost = roundCurrency(
                    qtyNum * factor * Number(stockIng?.precioCosto || 0)
                  );
                  return (
                    <div
                      key={`${row.ingredientId}-${idx}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <select
                          value={row.ingredientId}
                          onChange={(e) => {
                            const nextIng = ingById.get(e.target.value);
                            const nextUnit = nextIng?.unidadMedida || 'kg';
                            updateIngredientRow(idx, {
                              ingredientId: e.target.value,
                              unidadMedida: nextUnit,
                              factorConversion: '1'
                            });
                          }}
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                        >
                          {elaborationIngredients.map((ing) => (
                            <option key={ing.id} value={ing.id}>
                              {ing.nombre} (Stock: {ing.stock} {ing.unidadMedida || 'kg'} · Coste:{' '}
                              {formatMoney(ing.precioCosto, config)}/{ing.unidadMedida || 'kg'})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => removeIngredientRow(idx)}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                          title="Quitar insumo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-semibold text-slate-600">
                            Cantidad:
                          </label>
                          <input
                            type="number"
                            min="0.001"
                            step="any"
                            required
                            value={row.cantidad}
                            onChange={(e) => updateIngredientRow(idx, { cantidad: e.target.value })}
                            className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-right text-xs font-bold"
                          />
                          <select
                            value={currentUnit}
                            onChange={(e) => {
                              const nextUnit = e.target.value;
                              updateIngredientRow(idx, {
                                unidadMedida: nextUnit,
                                factorConversion: String(getAutoFactor(nextUnit, stockUnit))
                              });
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700"
                          >
                            {compatibleUnits.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="text-right text-[11px]">
                          {currentUnit !== stockUnit && (
                            <span className="mr-2 text-slate-400">
                              Descuenta: {stockDeducted} {stockUnit}
                            </span>
                          )}
                          <span className="font-semibold text-slate-700">
                            Coste: {formatMoney(lineCost, config)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 rounded-xl bg-violet-50/70 p-2.5 text-xs">
              <div>
                <p className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                  <Calculator className="h-3 w-3 text-violet-600" /> Coste receta
                </p>
                <p className="font-bold text-slate-900">
                  {formatMoney(recipeCostSummary.batchCost, config)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-500">Coste unitario</p>
                <p className="font-bold text-violet-700">
                  {formatMoney(recipeCostSummary.unitCost, config)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-500">Utilidad est.</p>
                <p
                  className={`font-bold ${
                    recipeCostSummary.margin >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {formatMoney(recipeCostSummary.margin, config)}
                </p>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 py-2.5 text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-50"
          >
            {saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Crear producto elaborado'}
          </button>
        </form>
      )}

      {/* Listado */}
      <div
        className={`${
          canEdit ? 'xl:col-span-7' : 'xl:col-span-12'
        } rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Productos Elaborados y Recetas</h2>
            <p className="text-xs text-slate-500">
              {elaboratedProducts.length} platos/recetas configurados
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre o código..."
              className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-violet-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-sm text-slate-400">
            No hay productos elaborados registrados.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => {
              const margin = roundCurrency(item.precioVenta - item.costeProduccion);
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200/80 p-4 transition hover:border-violet-300"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 text-xs font-bold text-slate-500">
                        {item.imagen ? (
                          <img src={item.imagen} alt={item.nombre} className="h-full w-full object-cover" />
                        ) : (
                          initialsOf(item.nombre)
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900">{item.nombre}</h3>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                            {item.codigo}
                          </span>
                          {!item.activo && <Badge>Inactivo</Badge>}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {item.categoria ? `${item.categoria} · ` : ''}
                          Rinde: {item.rendimientoReceta} {item.unidadMedida}
                          {item.requiereCocina
                            ? item.destinoKds === 'bar'
                              ? ' · Envía a KDS Bar'
                              : ' · Envía a KDS Cocina'
                            : ''}
                          {item.disponibleTpv ? ' · TPV' : ''}
                          {item.disponibleRestaurante ? ' · Mesas' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <p className="text-sm font-extrabold text-violet-700">
                          {formatMoney(item.precioVenta, config)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Coste: {formatMoney(item.costeProduccion, config)} · Ut:{' '}
                          <span
                            className={
                              margin >= 0
                                ? 'font-semibold text-emerald-700'
                                : 'font-semibold text-rose-600'
                            }
                          >
                            {formatMoney(margin, config)}
                          </span>
                        </p>
                      </div>
                      {canEdit && (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => handleEdit(item)}
                            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 hover:text-violet-700"
                            title="Editar"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteElaborated(item)}
                            className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                            title="Eliminar"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5 text-xs">
                    {(item.ingredientes || []).length === 0 ? (
                      <span className="text-slate-400">Sin insumos registrados en la receta</span>
                    ) : (
                      item.ingredientes.map((ing) => (
                        <span
                          key={ing.id}
                          className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {ing.ingredienteNombre}: {ing.cantidad} {ing.unidadMedida || ing.ingredienteUnidad || 'kg'}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* Modal para buscar y seleccionar insumos por categoría */}
      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Añadir insumo a la receta"
        subtitle="Selecciona una categoría o busca por nombre para agregar insumos del Inventario de Elaboración."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          {/* Filtro de categoría + Buscador */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-600">Categoría</label>
              <select
                value={pickerCategory}
                onChange={(e) => setPickerCategory(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-violet-500 focus:outline-none"
              >
                <option value="all">Todas las categorías</option>
                {pickerCategoryOptions.list.map((c) => (
                  <option key={c.nombre} value={c.nombre}>
                    {c.nombre}
                  </option>
                ))}
                {pickerCategoryOptions.hasUncategorized && (
                  <option value="__none__">Sin categoría</option>
                )}
              </select>
            </div>

            <div className="sm:col-span-7">
              <label className="block text-[11px] font-semibold text-slate-600">Buscar insumo</label>
              <div className="relative mt-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  autoFocus
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Buscar por nombre o código..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Chips rápidos de categorías */}
          {pickerCategoryOptions.list.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setPickerCategory('all')}
                className={`rounded-xl px-2.5 py-1 text-xs font-semibold transition ${
                  pickerCategory === 'all'
                    ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Todas
              </button>
              {pickerCategoryOptions.list.map((c) => {
                const active = pickerCategory.toLowerCase() === c.nombre.toLowerCase();
                return (
                  <button
                    key={c.nombre}
                    type="button"
                    onClick={() => setPickerCategory(c.nombre)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {c.imagen && (
                      <img
                        src={c.imagen}
                        alt={c.nombre}
                        className="h-4 w-4 rounded-full object-cover"
                      />
                    )}
                    {c.nombre}
                  </button>
                );
              })}
            </div>
          )}

          {/* Lista de insumos */}
          <div className="max-h-[360px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {filteredPickerIngredients.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No se encontraron insumos con este filtro.
              </div>
            ) : (
              filteredPickerIngredients.map((ing) => {
                const existingRow = form.ingredientes.find((r) => r.ingredientId === ing.id);
                const isAdded = Boolean(existingRow);
                const unit = ing.unidadMedida || 'kg';
                const compatibleUnits = getCompatibleUnits(unit);
                const selectedUnit = compatibleUnits.some((u) => u.value === pickerUnits[ing.id])
                  ? pickerUnits[ing.id]
                  : unit;
                const draftQty = pickerQuantities[ing.id] ?? '';
                const canAdd = Number.isFinite(Number(draftQty)) && Number(draftQty) > 0;
                return (
                  <div
                    key={ing.id}
                    className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 transition ${
                      isAdded ? 'bg-emerald-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {ing.nombre}
                        </p>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
                          {ing.codigo}
                        </span>
                        {ing.categoria && (
                          <span className="rounded-md bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                            {ing.categoria}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Stock:{' '}
                        <strong className={ing.stock <= 0 ? 'text-rose-600' : 'text-slate-700'}>
                          {ing.stock} {unit}
                        </strong>{' '}
                        · Coste: {formatMoney(ing.precioCosto, config)} / {unit}
                      </p>
                    </div>

                    {isAdded ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1.5 text-xs font-bold text-emerald-800">
                          <Check className="h-3.5 w-3.5" />
                          {existingRow.cantidad} {existingRow.unidadMedida || unit}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveIngredientById(ing.id)}
                          title="Quitar de la receta"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <input
                          type="number"
                          min="0.001"
                          step="any"
                          value={draftQty}
                          onChange={(e) =>
                            setPickerQuantities((prev) => ({
                              ...prev,
                              [ing.id]: e.target.value
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSelectIngredientFromPicker(ing);
                            }
                          }}
                          placeholder="Cant."
                          aria-label={`Cantidad para ${ing.nombre}`}
                          className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-xs font-bold text-slate-800 focus:border-violet-500 focus:outline-none"
                        />
                        <select
                          value={selectedUnit}
                          onChange={(e) =>
                            setPickerUnits((prev) => ({
                              ...prev,
                              [ing.id]: e.target.value
                            }))
                          }
                          aria-label={`Unidad para ${ing.nombre}`}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 focus:border-violet-500 focus:outline-none"
                        >
                          {compatibleUnits.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={!canAdd}
                          onClick={() => handleSelectIngredientFromPicker(ing)}
                          className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Añadir
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3">
            <span className="text-xs font-semibold text-slate-600">
              {form.ingredientes.length}{' '}
              {form.ingredientes.length === 1 ? 'insumo en la receta' : 'insumos en la receta'}
            </span>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-violet-700"
            >
              Listo
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
