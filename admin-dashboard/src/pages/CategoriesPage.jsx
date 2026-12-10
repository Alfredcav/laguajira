import { useState } from 'react';
import { FolderKanban, Plus, Pencil, Trash2 } from 'lucide-react';
import Modal from '../components/ui/Modal';

export default function CategoriesPage({
  categories,
  products,
  onCreateCategory,
  onRenameCategory,
  onDeleteCategory
}) {
  const [newName, setNewName] = useState('');
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = await onCreateCategory(newName.trim());
    if (created) setNewName('');
  };

  const handleRenameSubmit = async (e) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    const ok = await onRenameCategory(renameTarget.id, renameValue.trim());
    if (ok) setRenameTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Categorías ({categories.length})
          </h2>
          <p className="text-xs text-slate-500">
            Organiza tus artículos y filtra rápidamente en la pantalla de Caja (TPV)
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex flex-wrap gap-2">
          <input
            type="text"
            required
            maxLength={40}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nueva categoría (ej: Bebidas)..."
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none min-w-[220px]"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-600/20"
          >
            <Plus className="h-4 w-4" />
            Crear categoría
          </button>
        </form>
      </div>

      {categories.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Aún no has creado categorías. Crea la primera usando el formulario de arriba.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => {
            const count = products.filter(
              (p) => String(p.categoria || '').toLowerCase() === cat.nombre.toLowerCase()
            ).length;
            return (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                    <FolderKanban className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-slate-900">{cat.nombre}</h3>
                    <p className="text-xs text-slate-500">
                      {count} {count === 1 ? 'artículo' : 'artículos'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRenameTarget(cat);
                      setRenameValue(cat.nombre);
                    }}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-violet-50 hover:text-violet-600"
                    title="Renombrar categoría"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCategory(cat)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Eliminar categoría"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title={renameTarget ? `Renombrar "${renameTarget.nombre}"` : ''}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleRenameSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nuevo nombre</label>
            <input
              type="text"
              required
              maxLength={40}
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              Renombrar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
