import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

type Coordinate = { latitude: number; longitude: number };
type Region = Coordinate & { latitudeDelta?: number; longitudeDelta?: number };

type MapViewProps = {
  style?: any;
  region?: Region;
  children?: React.ReactNode;
  [key: string]: any;
};

export const PROVIDER_GOOGLE = 'google';

export function Marker({ title, pinColor }: { title?: string; pinColor?: string; coordinate?: Coordinate; [key: string]: any }) {
  return (
    <View pointerEvents="none" style={styles.marker}>
      <View style={[styles.markerDot, { backgroundColor: pinColor || '#4361ee' }]} />
      {title ? <Text style={styles.markerLabel}>{title}</Text> : null}
    </View>
  );
}

export function Polyline(_props: { coordinates?: Coordinate[]; strokeColor?: string; strokeWidth?: number; [key: string]: any }) {
  return null;
}

export default function MapView({ style, region, children }: MapViewProps) {
  return (
    <View style={[styles.map, style]}>
      <View pointerEvents="none" style={styles.mapArt}>
        <View style={[styles.road, styles.roadOne]} />
        <View style={[styles.road, styles.roadTwo]} />
        <View style={[styles.road, styles.roadThree]} />
        <View style={styles.centerPin}><Text style={styles.pinGlyph}>●</Text></View>
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            {region ? `Map preview · ${region.latitude.toFixed(3)}, ${region.longitude.toFixed(3)}` : 'Map preview'}
          </Text>
        </View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  map: { backgroundColor: '#e8edf0', overflow: 'hidden' },
  mapArt: { ...StyleSheet.absoluteFill, overflow: 'hidden', backgroundColor: '#e8edf0' },
  road: { position: 'absolute', height: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d5dde1', borderRadius: 10 },
  roadOne: { width: '130%', left: '-12%', top: '32%', transform: [{ rotate: '-18deg' }] },
  roadTwo: { width: '120%', left: '-10%', top: '65%', transform: [{ rotate: '22deg' }] },
  roadThree: { width: '110%', left: '24%', top: '45%', transform: [{ rotate: '78deg' }] },
  centerPin: { position: 'absolute', left: '50%', top: '42%', marginLeft: -10, marginTop: -10, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#4361ee' },
  pinGlyph: { color: '#fff', fontSize: 12 },
  marker: { position: 'absolute', left: '54%', top: '48%', alignItems: 'center' },
  markerDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: '#fff' },
  markerLabel: { marginTop: 2, paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, color: '#18212b', backgroundColor: '#fff', fontSize: 11 },
  notice: { position: 'absolute', left: 8, right: 8, bottom: 8, alignItems: 'center' },
  noticeText: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.9)', color: '#334155', fontSize: 11 },
});
