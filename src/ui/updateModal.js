import { triggerDirectApkDownload } from '../services/updater.js';
import { escapeHtml, ICONS } from './icons.js';

export function showUpdateModal(updateInfo, { mandatory = false, onClose } = {}) {
  const existing = document.getElementById('update-modal-backdrop');
  if (existing) existing.remove();

  const currentVer = escapeHtml(updateInfo?.currentVersion || '1.0.0');
  const latestVer = escapeHtml(updateInfo?.latestVersion || currentVer);
  const apkUrl = updateInfo?.apkUrl || '';
  const customNote = String(updateInfo?.note || '').trim();

  const backdrop = document.createElement('div');
  backdrop.id = 'update-modal-backdrop';
  backdrop.className = `modal-backdrop${mandatory ? ' update-modal-forced' : ''}`;
  backdrop.setAttribute('role', mandatory ? 'alertdialog' : 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'update-modal-title');
  if (mandatory) {
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:9999;';
  }

  backdrop.innerHTML = `
    <div class="modal-card update-modal-card">
      <div class="update-version-badge">v${currentVer} → v${latestVer}</div>
      <h2 id="update-modal-title" class="modal-title">${mandatory ? 'Zorunlu Güncelleme!' : 'Yeni Güncelleme Mevcut!'}</h2>
      <p class="modal-copy">
        ${
          customNote
            ? escapeHtml(customNote)
            : mandatory
              ? 'Devam edebilmek için uygulamanın yeni sürümünü indirip kurmanız gerekiyor.'
              : 'Oyuna yeni güncelleme geldi. Şimdi güncellemek ister misiniz?'
        }
      </p>
      <p class="modal-subnote">
        ${
          mandatory
            ? 'Aşağıdaki düğmeye bastığınızda yeni sürüm APK dosyası doğrudan indirilmeye başlar.'
            : "Evet'e bastığınızda yeni sürüm APK dosyası doğrudan indirilmeye başlar."
        }
      </p>
      <div class="modal-actions-stack">
        <button type="button" id="confirm-update-btn" class="btn-primary">
          ${ICONS.download}
          <span id="confirm-update-label">${mandatory ? `Şimdi Güncelle (v${latestVer})` : 'Evet, Güncelle'}</span>
        </button>
        ${
          mandatory
            ? ''
            : `
        <button type="button" id="dismiss-update-btn" class="btn-secondary">
          <span>Hayır, Daha Sonra</span>
        </button>
        `
        }
      </div>
    </div>
  `;

  const close = () => {
    backdrop.remove();
    onClose?.();
  };

  const confirmBtn = backdrop.querySelector('#confirm-update-btn');
  const confirmLabel = backdrop.querySelector('#confirm-update-label');
  confirmBtn?.addEventListener('click', () => {
    triggerDirectApkDownload(apkUrl);
    if (mandatory) {
      if (confirmLabel) {
        confirmLabel.textContent = `İndirme Başlatıldı · Tekrar İndir (v${latestVer})`;
      }
    } else {
      backdrop.remove();
    }
  });

  if (!mandatory) {
    backdrop.querySelector('#dismiss-update-btn')?.addEventListener('click', close);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) close();
    });
  } else {
    backdrop.addEventListener('click', (ev) => {
      ev.stopPropagation();
    });
  }

  const host = mandatory ? document.body : document.getElementById('app') || document.body;
  host.appendChild(backdrop);
}
