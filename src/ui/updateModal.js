import { triggerDirectApkDownload } from '../services/updater.js';
import { escapeHtml, ICONS } from './icons.js';

export function showUpdateModal(updateInfo, { onClose } = {}) {
  const existing = document.getElementById('update-modal-backdrop');
  if (existing) existing.remove();

  const currentVer = escapeHtml(updateInfo?.currentVersion || '1.0.0');
  const latestVer = escapeHtml(updateInfo?.latestVersion || currentVer);
  const apkUrl = updateInfo?.apkUrl || '';

  const backdrop = document.createElement('div');
  backdrop.id = 'update-modal-backdrop';
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'update-modal-title');

  backdrop.innerHTML = `
    <div class="modal-card update-modal-card">
      <div class="update-version-badge">v${currentVer} → v${latestVer}</div>
      <h2 id="update-modal-title" class="modal-title">Yeni Güncelleme Mevcut!</h2>
      <p class="modal-copy">
        Oyuna yeni güncelleme geldi. Şimdi güncellemek ister misiniz?
      </p>
      <p class="modal-subnote">
        Evet'e bastığınızda yeni sürüm APK dosyası doğrudan indirilmeye başlar.
      </p>
      <div class="modal-actions-stack">
        <button type="button" id="confirm-update-btn" class="btn-primary">
          ${ICONS.download}
          <span>Evet, Güncelle</span>
        </button>
        <button type="button" id="dismiss-update-btn" class="btn-secondary">
          <span>Hayır, Daha Sonra</span>
        </button>
      </div>
    </div>
  `;

  const close = () => {
    backdrop.remove();
    onClose?.();
  };

  backdrop.querySelector('#confirm-update-btn')?.addEventListener('click', () => {
    triggerDirectApkDownload(apkUrl);
    backdrop.remove();
  });

  backdrop.querySelector('#dismiss-update-btn')?.addEventListener('click', close);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) close();
  });

  const host = document.getElementById('app') || document.body;
  host.appendChild(backdrop);
}
