import { Capacitor } from '@capacitor/core';
import { NativeBiometric } from '@capgo/capacitor-native-biometric';

export async function isBiometricAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const result = await NativeBiometric.isAvailable({ useFallback: false });
    return Boolean(result.isAvailable);
  } catch {
    return false;
  }
}

export async function authenticateWithBiometrics(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    await NativeBiometric.verifyIdentity({
      title: 'Unlock KitaVault Admin',
      subtitle: 'Verify identity to view profit & admin controls',
      negativeButtonText: 'Use PIN Instead',
      maxAttempts: 3,
    });
    return true;
  } catch {
    return false;
  }
}
