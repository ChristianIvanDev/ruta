import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { c, f } from './tema.ts';

export function Boton({ children, alTocar, tono = 'verde', apagado = false }: { children: string; alTocar: () => void; tono?: 'verde' | 'claro' | 'rojo'; apagado?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled: apagado }} disabled={apagado} onPress={alTocar}
      style={({ pressed }) => [e.boton, e[tono], apagado && e.apagado, pressed && e.tocado]}
    >
      <Text style={[e.botonTexto, tono !== 'verde' && { color: tono === 'rojo' ? c.rojo : c.verde }, apagado && { color: c.gris }]}>{children}</Text>
    </Pressable>
  );
}

export function Campo({ nombre, ayuda, ...p }: { nombre: string; ayuda?: string } & TextInputProps) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={e.nombre}>{nombre}</Text>
      {ayuda ? <Text style={e.ayuda}>{ayuda}</Text> : null}
      <TextInput accessibilityLabel={nombre} placeholderTextColor={c.gris} {...p} style={[e.campo, p.multiline && { minHeight: 84, textAlignVertical: 'top' }]} />
    </View>
  );
}

/** Se anuncia al lector de pantalla: el error aparece lejos de donde se tocó. */
export const Falla = ({ children }: { children: string | null }) =>
  children ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={e.falla}>{children}</Text> : null;

export function Pantalla({ titulo, sobre, alVolver, children }: { titulo: string; sobre?: string; alVolver?: () => void; children: ReactNode }) {
  return (
    <>
      <View style={e.letrero}>
        <View style={e.marco}>
          {alVolver ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={alVolver} style={e.volver}><Text style={e.flecha}>←</Text></Pressable>
          ) : null}
          <View style={{ flex: 1 }}>
            {sobre ? <Text style={e.sobre}>{sobre}</Text> : null}
            <Text accessibilityRole="header" style={e.titulo}>{titulo}</Text>
          </View>
        </View>
      </View>
      {children}
    </>
  );
}

const e = StyleSheet.create({
  boton: { minHeight: 54, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10, borderWidth: 2 },
  verde: { backgroundColor: c.verde, borderColor: c.verde },
  claro: { backgroundColor: c.blanco, borderColor: c.verde },
  rojo: { backgroundColor: c.blanco, borderColor: c.rojo },
  apagado: { backgroundColor: c.linea, borderColor: c.linea },
  tocado: { transform: [{ scale: 0.98 }] },
  botonTexto: { fontFamily: f.fuerte, fontSize: 18, color: c.blanco, textAlign: 'center' },
  nombre: { fontFamily: f.media, fontSize: 16, color: c.tinta },
  ayuda: { fontFamily: f.normal, fontSize: 15, color: c.gris },
  campo: { fontFamily: f.normal, fontSize: 18, color: c.tinta, backgroundColor: c.blanco, borderWidth: 1.5, borderColor: c.gris, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 12, minHeight: 52 },
  falla: { fontFamily: f.media, fontSize: 16, lineHeight: 22, color: c.rojo, backgroundColor: c.rojoSuave, padding: 12, borderRadius: 8 },
  letrero: { backgroundColor: c.verde, padding: 6 },
  marco: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: c.blanco, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minHeight: 62 },
  volver: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -6 },
  flecha: { color: c.blanco, fontSize: 28, fontFamily: f.fuerte },
  sobre: { fontFamily: f.normal, fontSize: 14, color: c.blanco },
  titulo: { fontFamily: f.fuerte, fontSize: 22, lineHeight: 27, color: c.blanco },
});
