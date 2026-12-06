import { View } from 'react-native';
import { C } from '@/lib/theme';

/** The orange balance card (the portal uses a gradient; a solid brand orange with an amber edge looks the same on a phone). */
export function LinearGradientFallback({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: C.orange, borderRadius: 14, padding: 18, marginBottom: 12, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: -60, top: -40, width: 200, height: 200, borderRadius: 100, backgroundColor: C.amber, opacity: 0.35 }} />
      <View style={{ position: 'absolute', left: -40, bottom: -80, width: 180, height: 180, borderRadius: 90, backgroundColor: C.brand, opacity: 0.35 }} />
      {children}
    </View>
  );
}
