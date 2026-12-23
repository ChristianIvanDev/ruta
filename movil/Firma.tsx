import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { c, f } from './tema.ts';

const ANCHO = 1000;
const ALTO = 450;

/** Guarda la firma como trazos: pesa poco y se ve nítida a cualquier tamaño. */
export function Firma({ trazos, alCambiar, alFirmar }: { trazos: string; alCambiar: (t: string) => void; alFirmar: (firmando: boolean) => void }) {
  const [ancho, medir] = useState(1);
  const actual = useRef({ trazos, x: 0, y: 0 });
  actual.current.trazos = trazos;

  const punto = (ev: GestureResponderEvent, inicio: boolean) => {
    const a = actual.current;
    const limite = (v: number, m: number) => Math.max(0, Math.min(m, Math.round((v / ancho) * ANCHO)));
    const [x, y] = [limite(ev.nativeEvent.locationX, ANCHO), limite(ev.nativeEvent.locationY, ALTO)];
    if (a.trazos.length > 19_900 || (!inicio && Math.hypot(x - a.x, y - a.y) < 6)) return;
    a.trazos += `${inicio ? `M${x} ${y}` : ''}L${x} ${y}`;
    a.x = x;
    a.y = y;
    alCambiar(a.trazos);
  };

  return (
    <View style={{ gap: 6 }}>
      <View style={e.fila}>
        <Text style={e.nombre}>Firma de quien recibe</Text>
        {trazos ? <Pressable accessibilityRole="button" onPress={() => alCambiar('')} style={e.borrar}><Text style={e.borrarTexto}>Borrar firma</Text></Pressable> : null}
      </View>
      <View
        accessibilityLabel={trazos ? 'Firma capturada' : 'Espacio para firmar con el dedo'} testID="firma" style={e.hoja}
        onLayout={(ev) => medir(Math.max(1, ev.nativeEvent.layout.width))}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={(ev) => { alFirmar(true); punto(ev, true); }} onResponderMove={(ev) => punto(ev, false)}
        onResponderRelease={() => alFirmar(false)} onResponderTerminate={() => alFirmar(false)}
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox={`0 0 ${ANCHO} ${ALTO}`}>
            <Path d={`M60 ${ALTO - 90}L${ANCHO - 60} ${ALTO - 90}`} stroke={c.gris} strokeWidth={3} strokeDasharray="10 12" />
            {trazos ? <Path d={trazos} stroke={c.tinta} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
          </Svg>
        </View>
        {trazos ? null : <Text pointerEvents="none" style={e.pista}>Firma aquí con el dedo</Text>}
      </View>
    </View>
  );
}

/** Un toque sin querer no es una firma. */
export const hayFirma = (t: string): boolean => (t.match(/L/g)?.length ?? 0) >= 8;

const e = StyleSheet.create({
  fila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  nombre: { fontFamily: f.media, fontSize: 16, color: c.tinta },
  borrar: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  borrarTexto: { fontFamily: f.media, fontSize: 16, color: c.verde, textDecorationLine: 'underline' },
  hoja: { aspectRatio: ANCHO / ALTO, backgroundColor: c.blanco, borderWidth: 1.5, borderColor: c.gris, borderRadius: 8, overflow: 'hidden', justifyContent: 'center' },
  pista: { textAlign: 'center', fontFamily: f.normal, fontSize: 16, color: c.gris },
});
