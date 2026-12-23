import { Overpass_400Regular, Overpass_600SemiBold, Overpass_800ExtraBold, useFonts } from '@expo-google-fonts/overpass';
import { randomUUID } from 'expo-crypto';
import { fetch } from 'expo/fetch';
import { addNetworkStateListener } from 'expo-network';
import * as Llavero from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useReducer, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ritmo } from '../nucleo/ritmo.ts';
import { Telefono } from '../nucleo/telefono.ts';
import { aparato } from './aparato.ts';
import { Chofer } from './Chofer.tsx';
import { Descargo } from './Descargo.tsx';
import { abrirSqlite } from './sqlite.ts';
import { c } from './tema.ts';
import { Vincular } from './Vincular.tsx';

interface Acceso { servidor: string; ficha: string; nombre: string }

/** La ficha va en el almacén cifrado del teléfono, no en la base. */
const leerAcceso = (): Acceso | null => {
  const v = Llavero.getItem('acceso');
  return v ? JSON.parse(v) : null;
};

let servidor = '';
const telefono = new Telefono(abrirSqlite('ruta.db'), (ruta, init) => fetch(servidor + ruta, init as Parameters<typeof fetch>[1]) as unknown as Promise<Response>, randomUUID);

export function App() {
  const [letras] = useFonts({ Overpass_400Regular, Overpass_600SemiBold, Overpass_800ExtraBold });
  const [acepto, aceptar] = useState(() => Llavero.getItem('descargo') === '1');
  const [acceso, ponAcceso] = useState(leerAcceso);
  const [, pintar] = useReducer((n: number) => n + 1, 0);
  const ritmo = useRef<Ritmo | null>(null);

  useEffect(() => {
    if (!acceso) return;
    servidor = acceso.servidor;
    const r = new Ritmo(telefono, () => acceso.ficha, pintar);
    ritmo.current = r;
    r.ya();
    const red = addNetworkStateListener((e) => { if (e.isConnected) r.ya(); });
    const vista = AppState.addEventListener('change', (e) => { if (e === 'active') r.ya(); });
    return () => { red.remove(); vista.remove(); r.detener(); };
  }, [acceso]);

  const vincular = async (dir: string, codigo: string) => {
    // La firma y la foto de una persona no viajan sin cifrar. «localhost» no sale del teléfono: sirve para probar.
    if (!/^(https:\/\/[^/\s]+|http:\/\/localhost(:\d+)?$)/i.test(dir)) throw new Error('La dirección debe empezar con https://');
    const r = await fetch(`${dir}/vincular`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo }), signal: AbortSignal.timeout(20_000) })
      .catch(() => { throw new Error('No se pudo llegar al servidor. Revisa la dirección y tu señal.'); });
    const v = await r.json().catch(() => null);
    if (!r.ok || typeof v?.ficha !== 'string') throw new Error(typeof v?.error === 'string' ? v.error : 'Esa dirección no es de un servidor de Ruta.');
    telefono.ligar(v.chofer);
    const nuevo: Acceso = { servidor: dir, ficha: v.ficha, nombre: v.nombre };
    await Llavero.setItemAsync('acceso', JSON.stringify(nuevo));
    ponAcceso(nuevo);
  };

  const r = ritmo.current;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SafeAreaView edges={['top']} style={{ backgroundColor: c.verde }} />
      <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: c.papel }}>
        {/* Sin contar la barra de estado, el teclado tapa parte del botón de abajo. */}
        <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={initialWindowMetrics?.insets.top ?? 0} style={{ flex: 1 }}>
          {!letras ? <View /> : !acepto ? (
            <Descargo alAceptar={() => { Llavero.setItem('descargo', '1'); aceptar(true); }} />
          ) : !acceso || r?.fin === 'sin_acceso' ? (
            <Vincular servidorPrevio={acceso?.servidor ?? 'https://'} porEnviar={telefono.porEnviar()} vincular={vincular} />
          ) : (
            <Chofer telefono={telefono} nombre={acceso.nombre} fin={r?.fin ?? null} trabajando={r?.trabajando ?? false} sincronizar={() => ritmo.current?.ya()} pronto={() => ritmo.current?.pronto()} aparato={aparato} />
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
