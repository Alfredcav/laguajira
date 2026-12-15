const VARIANT_CLASSES = {
  green: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
  amber: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20',
  red: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20',
  blue: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20',
  purple: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/20',
  gray: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-500/20'
};

export function statusVariant(status) {
  const map = {
    Disponible: 'green',
    Entrada: 'green',
    Efectivo: 'green',
    Activo: 'green',
    Cajera: 'green',
    'Stock bajo': 'amber',
    Ajuste: 'amber',
    Transferencia: 'purple',
    Administrador: 'purple',
    Tarjeta: 'blue',
    Almacenero: 'blue',
    Camarero: 'amber',
    Cocinero: 'purple',
    Bartender: 'blue',
    Cocina: 'amber',
    Bar: 'purple',
    'Por lote': 'blue',
    'Bajo demanda': 'purple',
    Producción: 'green',
    Merma: 'amber',
    Desperdicio: 'red',
    Devolución: 'blue',
    Libre: 'green',
    Ocupada: 'blue',
    Pendiente: 'amber',
    'En preparación': 'blue',
    Listo: 'green',
    Entregado: 'gray',
    Agotado: 'red',
    Salida: 'red',
    Venta: 'blue',
    Inactivo: 'gray',
    'Sin control': 'gray',
    Otro: 'gray'
  };
  return map[status] || 'gray';
}

export default function Badge({ children, variant }) {
  const resolved = variant || statusVariant(children);
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${VARIANT_CLASSES[resolved] || VARIANT_CLASSES.gray}`}>
      {children}
    </span>
  );
}
