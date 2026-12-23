import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchCameraAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { Linking } from 'react-native';
import type { Aparato } from './Chofer.tsx';

const LADO = 1280;

export const aparato: Aparato = {
  tomarFoto: async () => {
    const { granted } = await requestCameraPermissionsAsync();
    if (!granted) throw new Error('Ruta necesita la cámara para la foto. Permítela en los ajustes del teléfono.');
    const r = await launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    const x = r.assets?.[0];
    if (r.canceled || !x) return null;
    // Una foto de 12 megapixeles no sale con mala señal. Volver a guardarla también quita la ubicación que trae.
    const tarea = ImageManipulator.manipulate(x.uri);
    if (Math.max(x.width, x.height) > LADO) tarea.resize(x.width >= x.height ? { width: LADO } : { height: LADO });
    const lista = await (await tarea.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.6, base64: true });
    const binario = atob(lista.base64!);
    return { uri: lista.uri, datos: Uint8Array.from(binario, (l) => l.charCodeAt(0)) };
  },
  abrirMapa: (direccion) => void Linking.openURL(`geo:0,0?q=${encodeURIComponent(direccion)}`).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`)),
};
