import type { Mundo } from './mundo.ts';

export interface Paso { dice: string; hacer?: (m: Mundo) => unknown; ver?: 'ana' | 'beto'; abre?: number }
export interface Situacion { id: string; nombre: string; pasos: Paso[] }

const LUPITA = 'Ferretería Lupita';

export const SITUACIONES: Situacion[] = [
  { id: 'sotano', nombre: 'Entregar sin señal', pasos: [
    { dice: `Ana llega a ${LUPITA} y pierde la señal.`, hacer: (m) => m.ana.ponSenal('sin') },
    { dice: 'Entrega el pedido con foto, nombre y firma. Queda guardado en su teléfono, marcado «Por enviar».', hacer: (m) => m.ana.entregar(0, 'Guadalupe Rey') },
    { dice: 'Vuelve la señal. El teléfono lo nota y envía la foto y la entrega sin que Ana haga nada.', hacer: (m) => m.ana.ponSenal('buena') },
    { dice: 'La oficina ya tiene la foto y la firma. Nada se capturó dos veces.', abre: 0 },
  ] },
  { id: 'respuesta', nombre: 'Se pierde la respuesta', pasos: [
    { dice: 'La señal es mala: lo que Ana envía llega, pero la respuesta se pierde en el camino.', hacer: (m) => m.ana.ponSenal('pierde') },
    { dice: `Ana entrega en ${LUPITA}. La oficina la recibe, pero el teléfono no se entera y va a insistir.`, hacer: (m) => m.ana.entregar(0, 'Guadalupe Rey'), abre: 0 },
    { dice: 'Mejora la señal y el teléfono la envía otra vez. Lleva el mismo identificador, así que el servidor contesta lo mismo sin volver a aplicarla.', hacer: (m) => m.ana.ponSenal('buena'), abre: 0 },
    { dice: 'Revisa el historial: hay una sola entrega, aunque se envió varias veces.', abre: 0 },
  ] },
  { id: 'cancelada', nombre: 'La cancelan tarde', pasos: [
    { dice: 'Ana está sin señal.', hacer: (m) => m.ana.ponSenal('sin') },
    { dice: `Entrega en ${LUPITA}.`, hacer: (m) => m.ana.entregar(0, 'Guadalupe Rey') },
    { dice: 'La oficina, que no lo sabe, cancela esa misma entrega.', hacer: (m) => m.oficina(`/entregas/${m.de(0).id}`, 'PATCH', { cancelada: true }), abre: 0 },
    { dice: 'Vuelve la señal. La mercancía ya está con el cliente: cuenta lo que pasó en la calle y la oficina recibe el pendiente de revisarla.', hacer: (m) => m.ana.ponSenal('buena'), abre: 0 },
  ] },
  { id: 'senas', nombre: 'Dos cambian lo mismo', pasos: [
    { dice: 'Ana está sin señal.', hacer: (m) => m.ana.ponSenal('sin') },
    { dice: `Corrige las señas de ${LUPITA}: «Portón verde, junto al banco».`, hacer: (m) => { m.ana.telefono.cambiarReferencia(m.de(0).id, 'Portón verde, junto al banco'); m.ana.ritmo.ya(); } },
    { dice: 'La oficina también las cambia: «Entrar por la calle de atrás».', hacer: (m) => m.oficina(`/entregas/${m.de(0).id}`, 'PATCH', { referencia: 'Entrar por la calle de atrás' }), abre: 0 },
    { dice: 'Vuelve la señal. Ninguna se borra en silencio: el teléfono muestra las dos. Elige tú cuál se queda.', hacer: (m) => m.ana.ponSenal('buena'), abre: 0 },
  ] },
  { id: 'otro', nombre: 'Se la dan a otro', pasos: [
    { dice: 'Ana está sin señal.', hacer: (m) => m.ana.ponSenal('sin') },
    { dice: `Entrega en ${LUPITA}, pero nadie más lo sabe.`, hacer: (m) => m.ana.entregar(0, 'Guadalupe Rey') },
    { dice: 'La oficina cree que Ana no llegó y le pasa la entrega a Beto.', hacer: (m) => m.oficina(`/entregas/${m.de(0).id}`, 'PATCH', { chofer: m.beto.id }), ver: 'beto', abre: 0 },
    { dice: 'Beto llega y también la cierra: nadie le abrió, porque ya la habían recibido.', hacer: (m) => { m.beto.telefono.fallar(m.de(0).id, 'No había nadie', null); m.beto.ritmo.ya(); }, ver: 'beto', abre: 0 },
    { dice: 'Ana recupera la señal. La entrega ya estaba cerrada: no se pisa, se guarda la foto de Ana en el historial y la oficina decide.', hacer: (m) => m.ana.ponSenal('buena'), ver: 'ana', abre: 0 },
  ] },
];
