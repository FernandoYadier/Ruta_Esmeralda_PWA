"use client";

import ItinerarioDias from "@/components/recorridos/ItinerarioDias";
import { useTramosReales } from "@/components/recorridos/useTramosReales";
import { armarDias, formatoDuracion, notaTraslados } from "@/lib/recorridos";

// Piezas de la página de un recorrido guardado que necesitan los traslados reales por carretera.
// La página es de servidor, así que esta parte vive aquí, en el cliente. Las dos piezas piden
// la misma ruta y comparten la respuesta (no se consulta dos veces).

export function ResumenRecorrido({ items }) {
  const tramos = useTramosReales(items.map((i) => i.lugar));
  const plan = armarDias(items, { tramos });

  return (
    <>
      <p className="mt-1 text-sm text-gray-600">
        {plan.totalParadas} {plan.totalParadas === 1 ? "parada" : "paradas"} · {plan.dias.length}{" "}
        {plan.dias.length === 1 ? "día" : "días"}
        {plan.totalParadas > 0 && ` · ≈ ${formatoDuracion(plan.totalMin)} entre visitas y traslados`}
      </p>
      {plan.totalParadas > 1 && <p className="mt-0.5 text-xs text-gray-500">{notaTraslados(plan)}</p>}
    </>
  );
}

export function ItinerarioRecorrido({ items, categoriaPorId }) {
  const tramos = useTramosReales(items.map((i) => i.lugar));
  const plan = armarDias(items, { tramos });

  return <ItinerarioDias plan={plan} categoriaPorId={categoriaPorId} />;
}
