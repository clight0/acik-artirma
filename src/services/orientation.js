import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Ekran yönü (portrait / landscape) yöneticisi.
 * Android APK içinde yerel Capacitor OrientationPlugin'i kullanır;
 * web tarayıcısında Screen Orientation API + CSS .is-landscape sınıfı devreye girer.
 */

const NativeOrientation = registerPlugin('Orientation');
let currentMode = 'portrait';

export function setScreenOrientation(mode) {
  const target = mode === 'landscape' ? 'landscape' : 'portrait';
  currentMode = target;

  const shell = document.getElementById('app');
  if (shell) {
    shell.classList.toggle('is-landscape', target === 'landscape');
  }
  document.body.classList.toggle('is-landscape-mode', target === 'landscape');

  // 1) Android Capacitor yerel plugin
  if (Capacitor.isNativePlatform()) {
    NativeOrientation.setOrientation({ mode: target }).catch(() => {});
    return;
  }

  // 2) Web Screen Orientation API (PWA / fullscreen destekleyen tarayıcılarda)
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      if (target === 'landscape') {
        screen.orientation.lock('landscape').catch(() => {});
      } else {
        screen.orientation.lock('portrait').catch(() => {
          try {
            screen.orientation.unlock?.();
          } catch {
            // yoksay
          }
        });
      }
    }
  } catch {
    // desteklenmiyorsa yalnızca CSS düzeni aktif kalır
  }
}

export function getScreenOrientationMode() {
  return currentMode;
}
