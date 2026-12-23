import { useEffect, useMemo, useState } from 'react';
import type { Interna, Suceso } from '../api/servicio.ts';
import type { Mundo } from './mundo.ts';

const ESTADO = { pendiente: 'Pendiente', entregada: 'Entregada', no_entregada: 'No entregada', cancelada: 'Cancelada' } as const;
const REVISAR: Record<string, string> = {
  cancelada: 'La habías cancelado, pero se entregó.', reasignada: 'Se la habías dado a otra persona, pero la entregó la primera.', doble: 'Dos personas la cerraron. Compara lo que envió cada una.',
};

function Foto({ mundo, huella }: { mundo: Mundo; huella: string }) {
  const url = useMemo(() => {
    const f = mundo.servicio.foto(huella);
    return f && URL.createObjectURL(new Blob([new Uint8Array(f)], { type: 'image/jpeg' }));
  }, [mundo, huella]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return url ? <img src={url} alt="Foto de la entrega" width={800} height={600} /> : null;
}

const Trazo = ({ firma }: { firma: string }) => <svg className="trazo" viewBox="0 0 1000 450" role="img" aria-label="Firma"><path d={firma} /></svg>;

function Historia({ mundo, sucesos }: { mundo: Mundo; sucesos: Suceso[] }) {
  const quien = (s: Suceso) => (s.quien === 'oficina' ? 'Oficina' : [mundo.ana, mundo.beto].find((m) => m.id === s.quien)?.nombre.split(' ')[0]);
  const que = ({ que: q, datos: d }: Suceso): string => {
    if (q === 'crear') return 'creó la entrega';
    if (q === 'revisar') return 'la marcó como revisada';
    if (q === 'entregar') return `la entregó a ${d.recibe}`;
    if (q === 'fallar') return `no pudo entregarla: ${String(d.motivo).toLowerCase()}`;
    if (q === 'referencia') return d.paso === 'conflicto' ? `quiso cambiar las señas a «${d.valor}», pero chocó con otro cambio` : `cambió las señas a «${d.valor}»`;
    return [
      d.cancelada && 'la canceló', d.reabrir && 'la reabrió', typeof d.chofer === 'string' && `se la dio a ${[mundo.ana, mundo.beto].find((m) => m.id === d.chofer)?.nombre.split(' ')[0]}`,
      typeof d.referencia === 'string' && `cambió las señas a «${d.referencia}»`, typeof d.direccion === 'string' && `cambió la dirección a «${d.direccion}»`,
    ].filter(Boolean).join(', ');
  };
  return (
    <ol className="historia">
      {sucesos.map((s) => (
        <li key={s.n}>
          <strong>{quien(s)}</strong> {que(s)}.
          {s.datos.paso === 'doble' ? <span className="nota"> Llegó cuando ya estaba cerrada.</span> : null}
          {typeof s.datos.foto === 'string' && s.datos.paso === 'doble' ? <span className="pruebas"><Foto mundo={mundo} huella={s.datos.foto} />{typeof s.datos.firma === 'string' ? <Trazo firma={s.datos.firma} /> : null}</span> : null}
        </li>
      ))}
    </ol>
  );
}

function Hoja({ mundo, e }: { mundo: Mundo; e: Interna }) {
  const [direccion, ponDireccion] = useState(e.direccion);
  const [referencia, ponReferencia] = useState(e.referencia);
  const [falla, ponFalla] = useState<string | null>(null);
  useEffect(() => ponDireccion(e.direccion), [e.direccion]);
  useEffect(() => ponReferencia(e.referencia), [e.referencia]);
  const mandar = (body: object) => void mundo.oficina(`/entregas/${e.id}`, 'PATCH', body).then(ponFalla);
  const otro = e.chofer === mundo.ana.id ? mundo.beto : mundo.ana;
  const cambio = direccion.trim() !== e.direccion || referencia.trim() !== e.referencia;
  return (
    <div className="hoja">
      {e.revisar ? (
        <div className="revisar" role="status">
          <p><strong>Por revisar.</strong> {REVISAR[e.revisar]}</p>
          <button type="button" onClick={() => void mundo.oficina(`/entregas/${e.id}/revisada`, 'POST')}>Ya la revisé</button>
        </div>
      ) : null}
      {e.foto || e.firma ? <div className="pruebas">{e.foto ? <Foto mundo={mundo} huella={e.foto} /> : null}{e.firma ? <Trazo firma={e.firma} /> : null}</div> : null}
      <form onSubmit={(ev) => { ev.preventDefault(); mandar({ ...(direccion.trim() !== e.direccion && { direccion }), ...(referencia.trim() !== e.referencia && { referencia }) }); }}>
        <label>Dirección<input value={direccion} onChange={(v) => ponDireccion(v.target.value)} maxLength={300} required /></label>
        <label>Señas del lugar<input value={referencia} onChange={(v) => ponReferencia(v.target.value)} maxLength={300} /></label>
        <div className="acciones">
          <button type="submit" disabled={!cambio}>Guardar cambios</button>
          {e.estado === 'pendiente' ? <button type="button" onClick={() => mandar({ chofer: otro.id })}>Dársela a {otro.nombre.split(' ')[0]}</button> : null}
          {e.estado === 'pendiente' ? <button type="button" onClick={() => mandar({ cancelada: true })}>Cancelar entrega</button> : null}
          {e.estado === 'no_entregada' || e.estado === 'cancelada' ? <button type="button" onClick={() => mandar({ reabrir: true })}>Reabrir</button> : null}
        </div>
        {falla ? <p role="alert" className="falla">{falla}</p> : null}
      </form>
      <h4>Historial</h4>
      <Historia mundo={mundo} sucesos={mundo.servicio.historial(e.id)} />
    </div>
  );
}

export function Oficina({ mundo, abierta, abrir }: { mundo: Mundo; abierta: string | null; abrir: (folio: string | null) => void }) {
  return (
    <ul className="lista">
      {mundo.entregas().sort((a, b) => a.folio.localeCompare(b.folio)).map((e) => {
        const si = abierta === e.folio;
        return (
          <li key={e.id} data-folio={e.folio}>
            <button type="button" className="renglon" aria-expanded={si} onClick={() => abrir(si ? null : e.folio)}>
              <span className="folio">{e.folio}</span>
              <span className="quien"><strong>{e.cliente}</strong><span>{e.nombre}{e.recibe ? `. Recibió ${e.recibe}` : e.motivo ? `. ${e.motivo}` : ''}</span></span>
              <span className={`estado ${e.revisar ? 'duda' : e.estado}`}>{e.revisar ? 'Por revisar' : ESTADO[e.estado]}</span>
            </button>
            {si ? <Hoja mundo={mundo} e={e} /> : null}
          </li>
        );
      })}
    </ul>
  );
}
