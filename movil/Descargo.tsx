import { ScrollView, StyleSheet, Text } from 'react-native';
import { Boton, Pantalla } from './piezas.tsx';
import { c, f } from './tema.ts';

export const DESCARGO = [
  'Ruta es un proyecto de estudio. No sustituye a la remisión, la carta porte ni a otro documento que exija la ley.',
  'La hora de cada entrega es la del teléfono y puede estar mal puesta. La firma es un dibujo: no es una firma electrónica con validez legal.',
  'Lo que aún no se envía existe solo en este teléfono. Si se pierde, se restablece o se desinstala la aplicación, esas entregas se pierden.',
  'Las fotos y las firmas son datos personales. Pide permiso a quien recibe y fotografía solo lo necesario.',
];

export function Descargo({ alAceptar }: { alAceptar: () => void }) {
  return (
    <Pantalla titulo="Antes de empezar">
      <ScrollView contentContainerStyle={e.hoja}>
        {DESCARGO.map((t) => <Text key={t} style={e.texto}>{t}</Text>)}
        <Text style={e.texto}>Se entrega como está, sin garantía. Quien la use responde por revisar sus entregas.</Text>
        <Boton alTocar={alAceptar}>Entiendo y acepto</Boton>
      </ScrollView>
    </Pantalla>
  );
}

const e = StyleSheet.create({
  hoja: { padding: 18, gap: 16 },
  texto: { fontFamily: f.normal, fontSize: 17, lineHeight: 25, color: c.tinta },
});
