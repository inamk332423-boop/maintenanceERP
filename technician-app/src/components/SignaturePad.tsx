import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { C } from '../theme';

/** Sign with a finger. Gives the signature as an SVG path (several strokes joined). */
export function SignaturePad({ value, onChange, onDrawing, height = 160 }: { value?: string; onChange: (path: string) => void; onDrawing?: (drawing: boolean) => void; height?: number }) {
  const [path, setPath] = useState(value ?? '');
  const cur = useRef(path);
  const cb = useRef({ onChange, onDrawing });
  cb.current = { onChange, onDrawing };
  const set = (p: string) => { cur.current = p; setPath(p); };

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { cb.current.onDrawing?.(true); set(`${cur.current} M${e.nativeEvent.locationX.toFixed(1)} ${e.nativeEvent.locationY.toFixed(1)}`); },
    onPanResponderMove: (e) => { set(`${cur.current} L${e.nativeEvent.locationX.toFixed(1)} ${e.nativeEvent.locationY.toFixed(1)}`); },
    onPanResponderRelease: () => { cb.current.onDrawing?.(false); cb.current.onChange(cur.current.trim()); },
    onPanResponderTerminate: () => { cb.current.onDrawing?.(false); cb.current.onChange(cur.current.trim()); },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => { if (!value && cur.current) set(''); }, [value]);

  return (
    <View {...pan.panHandlers} style={{ height, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 10, overflow: 'hidden' }}>
      <Svg width="100%" height={height}>
        <Path d={path} stroke={C.ink} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}
