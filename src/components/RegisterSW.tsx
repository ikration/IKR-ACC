'use client';
import { useEffect } from 'react';

export function RegisterSW() {
  useEffect(() => {
    const secure = location.protocol === 'https:' || location.hostname === 'localhost';
    if (secure && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
    }
  }, []);
  return null;
}
