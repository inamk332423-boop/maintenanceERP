import React, { useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn } from './ui';
import { isDemo } from '../api';
import { C } from '../theme';

/**
 * Full screen camera. It only takes a new photo with the camera: there is no way to pick one from the gallery.
 * With `scan` it reads a QR code instead and gives the text of the code.
 */
export function CameraCapture({ visible, title, onCapture, onScan, onCancel, scan }: {
  visible: boolean; title: string; onCapture?: (uri: string) => void; onScan?: (text: string) => void; onCancel: () => void; scan?: boolean;
}) {
  const [perm, ask] = useCameraPermissions();
  const ref = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);

  const shot = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const p = await ref.current?.takePictureAsync({ quality: 0.6 });
      if (p?.uri) onCapture?.(p.uri);
    } finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
        <Text style={st.title}>{title}</Text>
        {!perm ? null : !perm.granted ? (
          <View style={st.center}>
            <Text style={st.msg}>The camera is needed for this.</Text>
            <Btn title="Allow the camera" kind="primary" onPress={() => { void ask(); }} />
          </View>
        ) : (
          <CameraView
            ref={ref}
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={scan ? { barcodeTypes: ['qr'] } : undefined}
            onBarcodeScanned={scan ? (e) => { if (!done.current) { done.current = true; onScan?.(e.data); setTimeout(() => { done.current = false; }, 1500); } } : undefined}
          />
        )}
        <View style={st.bar}>
          <Btn title="Cancel" onPress={onCancel} />
          {!scan && perm?.granted ? <Btn title="Capture" kind="primary" big busy={busy} onPress={shot} /> : null}
          {isDemo && !scan ? <Btn title="Sample photo (demo)" onPress={() => onCapture?.(SAMPLE)} /> : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/** a small gray picture, used only in the demo so the flow can be tried on a computer without a camera */
const SAMPLE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNsaGj4DwAFhgKAkU3x1wAAAABJRU5ErkJggg==';

const st = StyleSheet.create({
  title: { color: '#fff', fontSize: 17, fontWeight: '700', textAlign: 'center', paddingVertical: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  msg: { color: '#fff', fontSize: 16 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, backgroundColor: C.ink },
});
