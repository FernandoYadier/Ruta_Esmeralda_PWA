import Link from "next/link";
// AJUSTA esta ruta al helper de Supabase (servidor) que ya uses en tu proyecto
import { createClient } from "@/lib/supabase/server";

/**
 * Resumen del panel de administración
 * Ubicación: src/app/admin/page.js  (se ve en /admin)
 *
 * Es un Server Component: cuenta los registros de cada tabla en el servidor,
 * así que no expone nada extra al navegador.
 */

// Tablas reales del esquema public de Supabase; ajusta las rutas si cambian
const STATS = [
  { label: "Usuarios", table: "perfiles", href: "/admin/usuarios" },
  { label: "Lugares", table: "lugares", href: "/admin/contenido" },
  { label: "Recorridos", table: "recorridos", href: "/admin/contenido" },
  { label: "Reseñas", table: "resenas", href: "/admin/contenido" },
  { label: "Reportes", table: "reportes", href: "/admin/contenido" },
  { label: "Promociones", table: "promociones", href: "/admin/contenido" },
];

const QUICK_ACTIONS = [
  {
    label: "Ver usuarios",
    description: "Consulta las cuentas registradas y sus roles.",
    href: "/admin/usuarios",
  },
  {
    label: "Gestionar contenido",
    description: "Administra lugares, recorridos y paradas.",
    href: "/admin/contenido",
  },
];

// Devuelve el total de filas de una tabla, o null si no se pudo consultar
async function getCount(supabase, table) {
  const { count, error } = await supabase
    .from(table)
    .select("*", { count: "exact", head: true });

  if (error) {
    console.error(
      `Resumen admin: no se pudo contar "${table}":`,
      error.message,
    );
    return null;
  }
  return count ?? 0;
}

export default async function AdminResumenPage() {
  const supabase = await createClient();
  const counts = await Promise.all(
    STATS.map((s) => getCount(supabase, s.table)),
  );
  const hasErrors = counts.some((c) => c === null);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-bold text-emerald-900">Resumen</h1>
        <p className="mt-1 text-sm text-slate-600">
          Vista general de lo que hay en Ruta Esmeralda.
        </p>
      </header>

      {hasErrors && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Algunos datos no se pudieron cargar. Revisa tu conexión con Supabase o
          los permisos (RLS) de las tablas.
        </div>
      )}

      <section aria-labelledby="estadisticas">
        <h2 id="estadisticas" className="sr-only">
          Estadísticas
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STATS.map((stat, i) => (
            <Link
              key={stat.table}
              href={stat.href}
              className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm transition hover:border-emerald-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600"
            >
              <p className="text-sm font-medium text-slate-500">{stat.label}</p>
              <p className="mt-2 text-3xl font-bold text-emerald-900">
                {counts[i] === null ? "—" : counts[i].toLocaleString("es-MX")}
              </p>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="accesos">
        <h2
          id="accesos"
          className="mb-3 text-lg font-semibold text-emerald-900"
        >
          Accesos rápidos
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {QUICK_ACTIONS.map((action) => (
            <Link
              key={action.href + action.label}
              href={action.href}
              className="rounded-2xl bg-emerald-50 p-5 transition hover:bg-emerald-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600"
            >
              <p className="font-semibold text-emerald-900">{action.label}</p>
              <p className="mt-1 text-sm text-slate-600">
                {action.description}
              </p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
