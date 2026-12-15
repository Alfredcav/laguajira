import { useState, useMemo } from 'react';
import { UserPlus, Search, Pencil, Trash2, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import Badge from '../components/ui/Badge';
import { initialsOf } from '../utils/format';

const ROLES = ['Administrador', 'Almacenero', 'Cajera', 'Camarero', 'Cocinero', 'Bartender'];

export default function UsersPage({ users, onSaveUser, onDeleteUser }) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('Todos');
  const [editingId, setEditingId] = useState(null);
  const [showPass, setShowPass] = useState(false);

  const [form, setForm] = useState({
    nombre: '',
    apellido: '',
    correo: '',
    usuario: '',
    contrasena: '',
    rol: 'Cajera',
    activo: true
  });

  const resetForm = () => {
    setEditingId(null);
    setShowPass(false);
    setForm({
      nombre: '',
      apellido: '',
      correo: '',
      usuario: '',
      contrasena: '',
      rol: 'Cajera',
      activo: true
    });
  };

  const handleEdit = (u) => {
    setEditingId(u.id);
    setShowPass(false);
    setForm({
      nombre: u.nombre,
      apellido: u.apellido,
      correo: u.correo,
      usuario: u.usuario,
      contrasena: '',
      rol: ROLES.includes(u.rol) ? u.rol : 'Cajera',
      activo: u.activo !== false
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      nombre: form.nombre.trim(),
      apellido: form.apellido.trim(),
      correo: form.correo.trim(),
      usuario: form.usuario.trim(),
      rol: form.rol,
      activo: form.activo
    };
    if (!editingId || form.contrasena) {
      payload.contrasena = form.contrasena;
    }

    const ok = await onSaveUser(editingId, payload);
    if (ok) resetForm();
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const matchRole = roleFilter === 'Todos' || u.rol === roleFilter;
      const matchText =
        !q ||
        u.nombre.toLowerCase().includes(q) ||
        u.apellido.toLowerCase().includes(q) ||
        u.correo.toLowerCase().includes(q) ||
        u.usuario.toLowerCase().includes(q);
      return matchRole && matchText;
    });
  }, [users, search, roleFilter]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Form */}
      <div className="lg:col-span-5 xl:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
              <UserPlus className="h-4 w-4" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              {editingId ? 'Editar usuario' : 'Nuevo usuario'}
            </h2>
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nombre <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={form.nombre}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                placeholder="Ej: Laura"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Apellido <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={form.apellido}
                onChange={(e) => setForm({ ...form, apellido: e.target.value })}
                placeholder="Ej: Pérez"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Correo Electrónico <span className="text-rose-500">*</span>
            </label>
            <input
              type="email"
              required
              maxLength={120}
              value={form.correo}
              onChange={(e) => setForm({ ...form, correo: e.target.value })}
              placeholder="correo@laguajira.cu"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Usuario <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={form.usuario}
                onChange={(e) => setForm({ ...form, usuario: e.target.value })}
                placeholder="Ej: lperez"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Rol <span className="text-rose-500">*</span>
              </label>
              <select
                value={form.rol}
                onChange={(e) => setForm({ ...form, rol: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm font-medium text-slate-800 focus:border-violet-500 focus:outline-none"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Contraseña {editingId ? '(opcional)' : <span className="text-rose-500">*</span>}
            </label>
            <div className="relative mt-1">
              <input
                type={showPass ? 'text' : 'password'}
                required={!editingId}
                minLength={editingId ? 0 : 4}
                maxLength={100}
                value={form.contrasena}
                onChange={(e) => setForm({ ...form, contrasena: e.target.value })}
                placeholder={editingId ? 'Dejar vacío para mantener la actual' : 'Mínimo 4 caracteres'}
                className="w-full rounded-xl border border-slate-200 py-2 pl-3 pr-10 text-sm focus:border-violet-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700"
                aria-label={showPass ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.activo}
              onChange={(e) => setForm({ ...form, activo: e.target.checked })}
              className="h-4 w-4 accent-violet-600"
            />
            Usuario activo
          </label>

          <button
            type="submit"
            className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-violet-600/20 transition hover:opacity-95"
          >
            {editingId ? 'Actualizar usuario' : 'Guardar usuario'}
          </button>
        </form>
      </div>

      {/* Right Table */}
      <div className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Usuarios del sistema ({users.length})
            </h2>
            <p className="text-xs text-slate-500">
              Personal con acceso al TPV y gestión (guardados en disco)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar usuario o correo..."
                className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-violet-500 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-violet-500 focus:outline-none"
            >
              <option value="Todos">Todos los roles</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3 pr-3">Nombre y Correo</th>
                <th className="px-3 py-3">Usuario</th>
                <th className="px-3 py-3">Rol</th>
                <th className="px-3 py-3">Estado</th>
                <th className="py-3 pl-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-sm text-slate-400">
                    {users.length === 0
                      ? 'Aún no hay usuarios registrados. Crea el primero usando el formulario.'
                      : 'No hay usuarios que coincidan con el filtro.'}
                  </td>
                </tr>
              ) : (
                filtered.map((u) => (
                  <tr key={u.id} className="transition hover:bg-slate-50/80">
                    <td className="py-3.5 pr-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-blue-600 text-xs font-bold text-white">
                          {initialsOf(`${u.nombre} ${u.apellido}`)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">
                            {u.nombre} {u.apellido}
                          </p>
                          <p className="truncate text-xs text-slate-400">{u.correo}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3.5 font-mono text-xs font-semibold text-slate-700">
                      @{u.usuario}
                    </td>
                    <td className="px-3 py-3.5">
                      <Badge>{u.rol}</Badge>
                    </td>
                    <td className="px-3 py-3.5">
                      <Badge>{u.activo !== false ? 'Activo' : 'Inactivo'}</Badge>
                    </td>
                    <td className="py-3.5 pl-3">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleEdit(u)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-violet-50 hover:text-violet-600"
                          title="Editar usuario"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingId === u.id) resetForm();
                            onDeleteUser(u);
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Eliminar usuario"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 shrink-0 text-violet-600" />
          Las contraseñas se almacenan cifradas en disco (`datos/usuarios.json`) y nunca se muestran en texto plano.
        </div>
      </div>
    </div>
  );
}
