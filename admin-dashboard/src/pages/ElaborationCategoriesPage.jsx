import { useState, useRef } from 'react';
import { FolderKanban, Plus, Pencil, Trash2, ImagePlus, X } from 'lucide-react';
import Modal from '../components/ui/Modal';

export default function ElaborationCategoriesPage({
  categories = [],
  ingredients = [],
  title = 'Categorías de Elaboración',
  subtitle = 'Categorías exclusivas para clasificar los insumos y materias primas del Inventario de Elaboración',
  placeholder = 'Nueva categoría (ej: Carnes, Lácteos)...',
  emptyText = 'Aún no has creado categorías de elaboración. Crea la primera para poder seleccionarla al registrar insumos.',
  itemLabelSingular = 'insumo',
  itemLabelPlural = 'insumos',
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onUploadImage,
  onNotify
}) {
  const [newName, setNewName] = useState('');
  const [newImage, setNewImage] = useState('');
  const [uploadingCreate, setUploadingCreate] = useState(false);
  const createFileRef = useRef(null);

  const [editTarget, setEditTarget] = useState(null);
  const [editName, setEditName] = useState('');
  const [editImage, setEditImage] = useState('');
  const [uploadingEdit, setUploadingEdit] = useState(false);
  const editFileRef = useRef(null);

  const uploadPhotoFile = async (file, setTargetImage, setUploading) => {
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
      setTargetImage(url);
    } catch (err) {
      onNotify?.(err.message || 'No se pudo subir la imagen.', true);
    } finally {
      setUploading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newName.trim() || uploadingCreate) return;
    const created = await onCreateCategory({
      nombre: newName.trim(),
      imagen: newImage
    });
    if (created) {
      setNewName('');
      setNewImage('');
      if (createFileRef.current) createFileRef.current.value = '';
    }
  };

  const openEditModal = (cat) => {
    setEditTarget(cat);
    setEditName(cat.nombre);
    setEditImage(cat.imagen || '');
    if (editFileRef.current) editFileRef.current.value = '';
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editTarget || !editName.trim() || uploadingEdit) return;
    const ok = await onUpdateCategory(editTarget.id, {
      nombre: editName.trim(),
      imagen: editImage
    });
    if (ok) {
      setEditTarget(null);
      setEditName('');
      setEditImage('');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {title} ({categories.length})
          </h2>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>

        <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2">
          <input
            ref={createFileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadPhotoFile(file, setNewImage, setUploadingCreate);
            }}
          />

          {newImage ? (
            <div className="relative h-9 w-9 shrink-0">
              <img
                src={newImage}
                alt="Vista previa"
                className="h-9 w-9 rounded-xl border border-slate-200 object-cover"
              />
              <button
                type="button"
                onClick={() => {
                  setNewImage('');
                  if (createFileRef.current) createFileRef.current.value = '';
                }}
                title="Quitar foto"
                className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-white shadow-xs hover:bg-rose-700"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          ) : null}

          <button
            type="button"
            disabled={uploadingCreate}
            onClick={() => createFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <ImagePlus className="h-4 w-4 text-violet-600" />
            {uploadingCreate ? 'Subiendo...' : newImage ? 'Cambiar foto' : 'Añadir foto'}
          </button>

          <input
            type="text"
            required
            maxLength={40}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={placeholder}
            className="min-w-[220px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
          />

          <button
            type="submit"
            disabled={uploadingCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-violet-600/20 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Crear categoría
          </button>
        </form>
      </div>

      {categories.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          {emptyText}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => {
            const count = ingredients.filter(
              (item) => String(item.categoria || '').toLowerCase() === cat.nombre.toLowerCase()
            ).length;
            return (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-violet-50 text-violet-700">
                    {cat.imagen ? (
                      <img
                        src={cat.imagen}
                        alt={cat.nombre}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <FolderKanban className="h-6 w-6" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-slate-900">{cat.nombre}</h3>
                    <p className="text-xs text-slate-500">
                      {count} {count === 1 ? itemLabelSingular : itemLabelPlural}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(cat)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-violet-50 hover:text-violet-600"
                    title="Editar nombre o foto"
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
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Editar "${editTarget.nombre}"` : ''}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Nombre de la categoría
            </label>
            <input
              type="text"
              required
              maxLength={40}
              autoFocus
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Foto de la categoría (opcional)
            </label>
            <input
              ref={editFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadPhotoFile(file, setEditImage, setUploadingEdit);
              }}
            />

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) uploadPhotoFile(file, setEditImage, setUploadingEdit);
              }}
              className="flex items-center gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5"
            >
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white text-violet-600">
                {editImage ? (
                  <img src={editImage} alt={editName} className="h-full w-full object-cover" />
                ) : (
                  <FolderKanban className="h-7 w-7 text-slate-300" />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-xs text-slate-500">
                  Sube o arrastra una imagen (PNG, JPG, WEBP) para identificar esta categoría.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={uploadingEdit}
                    onClick={() => editFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-violet-600" />
                    {uploadingEdit ? 'Subiendo...' : editImage ? 'Cambiar foto' : 'Subir foto'}
                  </button>
                  {editImage && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditImage('');
                        if (editFileRef.current) editFileRef.current.value = '';
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Quitar foto
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={uploadingEdit}
              className="rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              Guardar cambios
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
