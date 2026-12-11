import React, { useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn } from './ui';
import { isDemo } from '../api';
import { C } from '../theme';

/**
 * Full screen camera. It only takes a new photo with the camera: there is no way to pick one from the gallery.
 * With `scan` it reads a QR code instead and gives the text of the code.
 */
export function CameraCapture({ visible, title, onCapture, onScan, onCancel, scan, video, onVideo }: {
  visible: boolean; title: string; onCapture?: (uri: string) => void; onScan?: (text: string) => void; onCancel: () => void; scan?: boolean;
  /** record a short video (up to 30 seconds) instead of taking a photo */ video?: boolean; onVideo?: (uri: string) => void;
}) {
  const [perm, ask] = useCameraPermissions();
  const [mic, askMic] = useMicrophonePermissions();
  const [recording, setRecording] = useState(false);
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

  const rec = async () => {
    if (recording) { ref.current?.stopRecording(); return; }
    setRecording(true);
    try {
      const v = await ref.current?.recordAsync({ maxDuration: 30 });
      if (v?.uri) onVideo?.(v.uri);
    } finally { setRecording(false); }
  };

  const needMic = !!video && !!mic && !mic.granted;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
        <Text style={st.title}>{title}</Text>
        {!perm ? null : needMic ? (
          <View style={st.center}>
            <Text style={st.msg}>The microphone is needed for the video sound.</Text>
            <Btn title="Allow the microphone" kind="primary" onPress={() => { void askMic(); }} />
          </View>
        ) : !perm.granted ? (
          <View style={st.center}>
            <Text style={st.msg}>The camera is needed for this.</Text>
            <Btn title="Allow the camera" kind="primary" onPress={() => { void ask(); }} />
          </View>
        ) : (
          <CameraView
            ref={ref}
            style={{ flex: 1 }}
            facing="back"
            mode={video ? 'video' : 'picture'}
            barcodeScannerSettings={scan ? { barcodeTypes: ['qr'] } : undefined}
            onBarcodeScanned={scan ? (e) => { if (!done.current) { done.current = true; onScan?.(e.data); setTimeout(() => { done.current = false; }, 1500); } } : undefined}
          />
        )}
        <View style={st.bar}>
          <Btn title="Cancel" onPress={onCancel} />
          {!scan && !video && perm?.granted ? <Btn title="Capture" kind="primary" big busy={busy} onPress={shot} /> : null}
          {video && perm?.granted && !needMic ? <Btn title={recording ? 'Stop and use video' : 'Record a video'} kind={recording ? 'danger' : 'primary'} big onPress={rec} /> : null}
          {isDemo && !scan && !video ? <Btn title="Sample photo (demo)" onPress={() => onCapture?.(SAMPLE)} /> : null}
          {isDemo && video ? <Btn title="Sample video (demo)" onPress={() => onVideo?.('demo://video')} /> : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/** a small gray picture, used only in the demo so the flow can be tried on a computer without a camera */
const SAMPLE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNsaGj4DwAFhgKAkU3x1wAAAABJRU5ErkJggg==';

const st = StyleSheet.create({
  title: { color: '#fff', fontSize: 19, fontWeight: '700', textAlign: 'center', paddingVertical: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  msg: { color: '#fff', fontSize: 18 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, backgroundColor: C.ink },
});
