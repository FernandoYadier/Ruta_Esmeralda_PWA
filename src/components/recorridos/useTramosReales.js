"use client";

import { useEffect, useState } from "react";
import { obtenerRuta } from "@/lib/ruteo";

const tieneUbicacion = (lugar) => Number.isFinite(lugar?.latitud) && Number.isFinite(lugar?.longitud);

// Pide los traslados reales por carretera entre los lugares (en orden) y los devuelve como
// [{ km, min }, ...] para pasárselos a armarDias. Mientras llegan, o si no se pueden obtener
// (sin internet, servicio caído, algún lugar sin coordenadas), devuelve null y la pantalla
// sigue mostrando la estimación en línea recta.
// Es la misma consulta que usa el mapa para dibujar la ruta, así que no se pide dos veces.
export function useTramosReales(lugares) {
  const completos = lugares.length > 1 && lugares.every(tieneUbicacion);
  // Clave en texto: el efecto solo se vuelve a ejecutar cuando cambian las paradas, no en cada render.
  const clave = completos ? lugares.map((l) => `${l.latitud},${l.longitud}`).join(";") : "";
  const [resultado, setResultado] = useState({ clave: "", tramos: null });

  useEffect(() => {
    if (!clave) return;
    let cancelado = false;
    const puntos = clave.split(";").map((par) => par.split(",").map(Number));
    obtenerRuta(puntos).then((ruta) => {
      if (!cancelado) setResultado({ clave, tramos: ruta?.tramos ?? null });
    });
    return () => {
      cancelado = true;
    };
  }, [clave]);

  // Si las paradas cambiaron y aún no llega la respuesta, el resultado anterior ya no aplica.
  return resultado.clave === clave ? resultado.tramos : null;
}
