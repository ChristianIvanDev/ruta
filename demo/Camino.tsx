import { useEffect, useRef } from 'react';
import { TRAMO, type Movil, type Senal } from './mundo.ts';

const OPCIONES: [Senal, string][] = [['buena', 'Con señal'], ['pierde', 'Se pierde la respuesta'], ['sin', 'Sin señal']];

export function Camino({ movil }: { movil: Movil }) {
  const carro = useRef<HTMLDivElement>(null);
  const v = movil.viaje;
  useEffect(() => {
    const el = carro.current;
    if (!el || !v) return;
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const x = (n: number) => `translateX(${v.va ? n : -n}cqw)`;
    // Hasta la barrera y se detiene, o el camino completo.
    const a = quieto
      ? el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: v.muere ? 0 : 1 }], { duration: TRAMO, fill: 'both' })
      : v.muere
        ? el.animate([{ transform: x(0), opacity: 1 }, { transform: x(27), opacity: 1, offset: 0.55, easing: 'linear' }, { transform: x(27), opacity: 1, offset: 0.8 }, { transform: x(27), opacity: 0 }], { duration: TRAMO, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'both' })
        : el.animate([{ transform: x(0) }, { transform: x(68) }], { duration: TRAMO, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'both' });
    return () => a.cancel();
  }, [v]);

  return (
    <div className="camino">
      <fieldset>
        <legend>Señal de {movil.nombre.split(' ')[0]}</legend>
        {OPCIONES.map(([s, t]) => (
          <label key={s}><input type="radio" name="senal" checked={movil.senal === s} onChange={() => movil.ponSenal(s)} />{t}</label>
        ))}
      </fieldset>
      <div className={`via ${movil.senal}`} aria-hidden="true">
        <div className="carril" /><div className="carril" />
        {movil.senal === 'buena' ? null : <div className="barrera" />}
        {v ? <div key={v.n} ref={carro} className={`carga ${v.va ? 'ida' : 'vuelta'}`}>{v.que}</div> : null}
      </div>
    </div>
  );
}
