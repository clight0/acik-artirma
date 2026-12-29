import { triggerDirectApkDownload } from '../services/updater.js';
import { escapeHtml, ICONS } from './icons.js';

export function showUpdateModal(updateInfo) {
  const existing = document.getElementById('update-modal-backdrop');
  if (existing) existing.remove();

  const currentVer = escapeHtml(updateInfo?.currentVersion || '1.0.0');
  const latestVer = escapeHtml(updateInfo?.latestVersion || currentVer);
  const apkUrl = updateInfo?.apkUrl || '';

  const backdrop = document.createElement('div');
  backdrop.id = 'update-modal-backdrop';
  backdrop.className = 'modal-backdrop update-modal-forced';
  backdrop.setAttribute('role', 'alertdialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'update-modal-title');
  backdrop.style.cssText = 'position:fixed;inset:0;z-index:9999;';

  backdrop.innerHTML = `
    <div class="modal-card update-modal-card">
      <div class="update-version-badge">v${currentVer} → v${latestVer}</div>
      <h2 id="update-modal-title" class="modal-title">Zorunlu Güncelleme!</h2>
      <p class="modal-copy">
        Oyunun yeni sürümü yayınlandı. Devam edebilmek için uygulamayı güncellemeniz gerekiyor.
      </p>
      <p class="modal-subnote">
        Güncellemeden oyuna giriş yapılamaz. Aşağıdaki düğmeye bastığınızda yeni sürüm APK dosyası doğrudan indirilmeye başlar.
      </p>
      <div class="modal-actions-stack">
        <button type="button" id="confirm-update-btn" class="btn-primary">
          ${ICONS.download}
          <span id="confirm-update-label">Şimdi Güncelle (v${latestVer})</span>
        </button>
      </div>
    </div>
  `;

  const confirmBtn = backdrop.querySelector('#confirm-update-btn');
  const confirmLabel = backdrop.querySelector('#confirm-update-label');
  confirmBtn?.addEventListener('click', () => {
    triggerDirectApkDownload(apkUrl);
    if (confirmLabel) {
      confirmLabel.textContent = `İndirme Başlatıldı · Tekrar İndir (v${latestVer})`;
    }
  });

  // Zorunlu güncelleme: arka plana tıklama veya ESC ile kapatılamaz
  backdrop.addEventListener('click', (ev) => {
    ev.stopPropagation();
  });

  document.body.appendChild(backdrop);
}
