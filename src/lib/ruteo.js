// Ruteo por calles reales: dado un conjunto de paradas, pide a un servicio de enrutamiento
// el trazo que sigue calles, avenidas y carreteras, y los kilómetros y minutos de cada tramo.
//
// Usa OSRM (basado en datos de OpenStreetMap). El servidor público "router.project-osrm.org" es un
// demo gratuito sin garantías ni llave: sirve para desarrollo y tráfico ligero. Si la app crece,
// basta con cambiar SERVICIO_RUTEO por un OSRM propio u otro proveedor compatible
// (p. ej. un endpoint de OpenRouteService/Mapbox que devuelva GeoJSON) sin tocar el resto del código.
//
// Importante: OSRM calcula el camino más rápido según el tipo de vía y su velocidad típica.
// NO conoce el tráfico en vivo ni cierres del día, así que los minutos son "sin tráfico".
const SERVICIO_RUTEO = "https://router.project-osrm.org/route/v1/driving";
const TIEMPO_MAXIMO_MS = 10000;
const ESPERA_TRAS_FALLO_MS = 30000; // no insistir al servicio si acaba de fallar
const PREFIJO_CACHE = "ruta-calles-v2:";
const PREFIJOS_ANTERIORES = ["ruta-calles:"]; // versiones viejas del formato guardado

// Caché en memoria (misma sesión), promesas en curso (evita pedir dos veces lo mismo a la vez)
// y último fallo por ruta (evita martillar al servidor cuando no responde).
const enMemoria = new Map();
const enCurso = new Map();
const fallos = new Map();
let anterioresLimpiados = false;

function esPunto(p) {
  return Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
}

function esTramo(t) {
  return t !== null && typeof t === "object" && Number.isFinite(t.km) && Number.isFinite(t.min);
}

// Un resultado válido es { trazo: [[lat, lng], ...], tramos: [{ km, min }, ...] | null }.
function esResultado(r) {
  return (
    r !== null &&
    typeof r === "object" &&
    Array.isArray(r.trazo) &&
    r.trazo.length > 1 &&
    r.trazo.every(esPunto) &&
    (r.tramos === null || (Array.isArray(r.tramos) && r.tramos.every(esTramo)))
  );
}

// Clave estable: coordenadas redondeadas a 5 decimales (~1 m).
function clavePara(puntos) {
  return PREFIJO_CACHE + puntos.map(([lat, lng]) => `${lat.toFixed(5)},${lng.toFixed(5)}`).join(";");
}

function borrarGuardados(prefijos) {
  try {
    for (const k of Object.keys(localStorage)) {
      if (prefijos.some((p) => k.startsWith(p))) localStorage.removeItem(k);
    }
  } catch {
    /* sin almacenamiento disponible */
  }
}

function leerAlmacenado(clave) {
  try {
    const texto = localStorage.getItem(clave);
    if (!texto) return null;
    const datos = JSON.parse(texto);
    return esResultado(datos) ? datos : null;
  } catch {
    return null;
  }
}

function guardarAlmacenado(clave, resultado) {
  if (!anterioresLimpiados) {
    anterioresLimpiados = true;
    borrarGuardados(PREFIJOS_ANTERIORES);
  }
  try {
    localStorage.setItem(clave, JSON.stringify(resultado));
  } catch {
    // Almacenamiento lleno: se borran solo las rutas guardadas por este módulo y se reintenta una vez.
    borrarGuardados([PREFIJO_CACHE]);
    try {
      localStorage.setItem(clave, JSON.stringify(resultado));
    } catch {
      /* sin almacenamiento disponible: se sigue sin caché persistente */
    }
  }
}

async function pedirRuta(puntos) {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIEMPO_MAXIMO_MS);

  try {
    // OSRM espera "longitud,latitud" separados por ";".
    const coordenadas = puntos.map(([lat, lng]) => `${lng},${lat}`).join(";");
    const url = `${SERVICIO_RUTEO}/${coordenadas}?overview=full&geometries=geojson&steps=false`;
    const respuesta = await fetch(url, { signal: controlador.signal });
    if (!respuesta.ok) throw new Error(`Ruteo: HTTP ${respuesta.status}`);

    const datos = await respuesta.json();
    const ruta = datos?.routes?.[0];
    const geometria = ruta?.geometry?.coordinates;
    if (datos?.code !== "Ok" || !Array.isArray(geometria) || geometria.length < 2) {
      throw new Error("Ruteo: respuesta sin trazo");
    }

    // GeoJSON viene como [lng, lat]; Leaflet usa [lat, lng].
    const trazo = geometria.map(([lng, lat]) => [lat, lng]);

    // Un "leg" por cada par de paradas consecutivas: metros y segundos.
    const legs = ruta.legs;
    const tramos =
      Array.isArray(legs) &&
      legs.length === puntos.length - 1 &&
      legs.every((l) => Number.isFinite(l?.distance) && Number.isFinite(l?.duration))
        ? legs.map((l) => ({
            km: Math.round(l.distance / 100) / 10,
            min: Math.max(1, Math.round(l.duration / 60)),
          }))
        : null;

    return { trazo, tramos };
  } finally {
    clearTimeout(temporizador);
  }
}

/**
 * Devuelve { trazo, tramos } para las paradas en orden, o null si no se pudo obtener
 * (sin internet, servicio caído, sin camino posible, etc.). Quien lo llame decide qué mostrar entonces.
 *   trazo  → [[lat, lng], ...] siguiendo calles y carreteras.
 *   tramos → [{ km, min }, ...], uno por cada par de paradas consecutivas (o null si el servicio no los dio).
 *
 * @param {Array<[number, number]>} puntos  Lista de [lat, lng] en el orden del recorrido.
 */
export async function obtenerRuta(puntos) {
  const validos = (puntos ?? []).filter(esPunto);
  if (validos.length < 2) return null;

  const clave = clavePara(validos);
  if (enMemoria.has(clave)) return enMemoria.get(clave);

  const guardado = leerAlmacenado(clave);
  if (guardado) {
    enMemoria.set(clave, guardado);
    return guardado;
  }

  if (Date.now() - (fallos.get(clave) ?? 0) < ESPERA_TRAS_FALLO_MS) return null;

  if (!enCurso.has(clave)) {
    const peticion = pedirRuta(validos)
      .then((resultado) => {
        enMemoria.set(clave, resultado);
        guardarAlmacenado(clave, resultado);
        return resultado;
      })
      .catch(() => {
        fallos.set(clave, Date.now());
        return null;
      })
      .finally(() => enCurso.delete(clave));
    enCurso.set(clave, peticion);
  }
  return enCurso.get(clave);
}

/** Solo el trazo ([[lat, lng], ...]) o null; lo usa el mapa para dibujar la línea. */
export async function obtenerRutaPorCalles(puntos) {
  return (await obtenerRuta(puntos))?.trazo ?? null;
}
