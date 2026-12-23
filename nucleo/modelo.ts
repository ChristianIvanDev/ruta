/** Lo que se dicen el teléfono y el servidor. */

export type Estado = 'pendiente' | 'entregada' | 'no_entregada' | 'cancelada';

export interface Entrega {
  id: string;
  folio: string;
  fecha: string;
  orden: number;
  cliente: string;
  direccion: string;
  /** Señas del lugar. La pueden cambiar la oficina y el chofer. */
  referencia: string;
  estado: Estado;
  recibe: string | null;
  motivo: string | null;
}

export const MOTIVOS = ['No había nadie', 'Dirección equivocada', 'No la quisieron recibir', 'No se pudo llegar'] as const;

export type Operacion =
  | { id: string; entrega: string; hora: string; tipo: 'entregar'; recibe: string; firma: string; foto: string }
  | { id: string; entrega: string; hora: string; tipo: 'fallar'; motivo: string; foto: string | null }
  /** «antes» es lo que el chofer veía al escribir: así se sabe si alguien más lo cambió. */
  | { id: string; entrega: string; hora: string; tipo: 'referencia'; antes: string; valor: string };

export type Resultado =
  | { id: string; paso: 'aplicada' }
  /** Se guardó, pero la oficina debe revisarla. */
  | { id: string; paso: 'revisar'; causa: 'cancelada' | 'reasignada' }
  /** Ya estaba cerrada. La evidencia se conserva en el historial. */
  | { id: string; paso: 'doble' }
  | { id: string; paso: 'conflicto'; actual: string }
  | { id: string; paso: 'rechazada'; porque: string };

export type Cambio = { quitada: false; entrega: Entrega } | { quitada: true; id: string };

export interface PedidoSync { desde: number; operaciones: Operacion[] }
export interface RespuestaSync { resultados: Resultado[]; cambios: Cambio[]; hasta: number; hayMas: boolean }

export const LOTE = 50;
export const MAXIMO_FOTO = 2_000_000;

/** Cómo se ve la entrega con lo que el chofer hizo y aún no llega al servidor. */
export function conPendientes(e: Entrega, ops: Operacion[]): Entrega {
  return ops.reduce<Entrega>((v, o) => {
    if (o.tipo === 'entregar') return { ...v, estado: 'entregada', recibe: o.recibe, motivo: null };
    if (o.tipo === 'fallar') return { ...v, estado: 'no_entregada', motivo: o.motivo, recibe: null };
    return { ...v, referencia: o.valor };
  }, e);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HUELLA = /^[0-9a-f]{64}$/;
/** Solo trazos: la firma se dibuja como SVG y no debe poder traer otra cosa. */
const FIRMA = /^(M\d{1,4} \d{1,4}(L\d{1,4} \d{1,4})+)+$/;

const texto = (v: unknown, maximo: number, minimo = 1): v is string => typeof v === 'string' && v.trim().length >= minimo && v.length <= maximo;

export const esHuella = (v: unknown): v is string => typeof v === 'string' && HUELLA.test(v);

/** Devuelve la operación con solo los campos conocidos, o el motivo por el que no sirve. */
export function leerOperacion(o: unknown): Operacion | string {
  if (typeof o !== 'object' || o === null) return 'no es una operación';
  const v = o as Record<string, unknown>;
  if (typeof v.id !== 'string' || !UUID.test(v.id)) return 'identificador';
  if (typeof v.entrega !== 'string' || !UUID.test(v.entrega)) return 'entrega';
  if (typeof v.hora !== 'string' || v.hora.length > 30 || Number.isNaN(Date.parse(v.hora))) return 'hora';
  const comun = { id: v.id, entrega: v.entrega, hora: v.hora };
  if (v.tipo === 'entregar') {
    if (!texto(v.recibe, 80)) return 'nombre de quien recibe';
    if (typeof v.firma !== 'string' || v.firma.length > 20_000 || !FIRMA.test(v.firma)) return 'firma';
    if (!esHuella(v.foto)) return 'foto';
    return { ...comun, tipo: 'entregar', recibe: v.recibe.trim(), firma: v.firma, foto: v.foto };
  }
  if (v.tipo === 'fallar') {
    if (!texto(v.motivo, 200)) return 'motivo';
    if (v.foto !== null && !esHuella(v.foto)) return 'foto';
    return { ...comun, tipo: 'fallar', motivo: v.motivo.trim(), foto: v.foto };
  }
  if (v.tipo === 'referencia') {
    if (!texto(v.antes, 300, 0) || !texto(v.valor, 300, 0)) return 'referencia';
    return { ...comun, tipo: 'referencia', antes: v.antes, valor: v.valor };
  }
  return 'tipo';
}
