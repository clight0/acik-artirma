# Açık Artırma

Mobil öncelikli (dikey / portrait), çok kategorili canlı **açık artırma ve kadro kurma** oyunu. İlk aktif paket olan **Futbol** ile 11'ini kur, kulüp/ülke kimyasını yakala ve simüle edilmiş maçta ya da 4'lü lig turnuvasında şampiyon ol!

## İndir (Android APK)

- **Son Sürüm APK:** [acik-artirma.apk indir](https://github.com/clight0/acik-artirma/releases/latest/download/acik-artirma.apk)
- **Tüm Sürümler:** [GitHub Releases](https://github.com/clight0/acik-artirma/releases)

> Kurulum: APK dosyasını Android telefonunuza indirdikten sonra dokunarak kurun. İlk kurulumda tarayıcı/dosya yöneticisi için *"Bilinmeyen uygulamalara izin ver"* onayını vermeniz gerekebilir.

## Özellikler

- **Genişletilebilir Kategori Mimarisi:** `src/data/packs.js` sayesinde oyun yalnızca futbolla sınırlı değildir. İleride Basketbol, Sinema, Espor gibi yeni paketler yalnızca bir JSON havuzu eklenerek oyuna dahil edilebilir.
- **4 Farklı Oyun Modu:**
  - **Bot Karşı (2 Kişi):** Siz vs akıllı yapay zeka
  - **Aynı Cihaz (2 Kişi):** Pass & Play
  - **4'lü Masa (4 Kişi):** Siz + 3 farklı stile sahip bot
  - **4'lü Aynı Cihaz (4 Kişi):** 4 arkadaş Pass & Play
- **Gerçekçi Müzayede Kuralları:**
  - Başlangıç bakiyesi **10.00 TL** (`+0.50 TL` / `+1.00 TL` adımlarla pey).
  - **10 saniye** geri sayım + **anti-sniping:** Pey geldiğinde kalan süre 3 saniyenin altındaysa otomatik **3 saniyeye** uzar.
  - **11 Kişilik Kadro & Zorunlu Kaleci:** Her oyuncu en az `1 KL` olmak üzere 11 oyuncu almak zorundadır.
  - **Minimum Bakiye Kilidi:** Kalan boş yer sayısı × `0.50 TL` kadar rezerv kilitlenir (örneğin 3 boş yer varsa, birini alınca kalan 2 yer için `1.00 TL` kilitlenir). Bütçe yetmediğinde veya kadro dolduğunda butonlar otomatik kilitlenir.
- **Ücretsiz API + Çevrimdışı Öncelikli:**
  - Yerel `src/data/football.json` havuzunda 72 futbolcu (KL/DEF/ORT/FOR, 65–95 reyting) bulunur; internet olmadan eksiksiz çalışır.
  - İsteğe bağlı **TheSportsDB** ücretsiz açık API entegrasyonu (`key: 123`, kayıt gerektirmez) açık olduğunda gerçek oyuncu portrelerini çeker ve `localStorage` üzerinde önbellekler. Hız limiti veya çevrimdışı durumda otomatik olarak kulüp renkli vektör forma görünümüne düşer.
- **Kadro & Saha Dizilimi:** Dikey SVG futbol sahası üzerinde formasyon görünümü, ortalama güç, kulüp/ülke kimya puanı ve pozisyon dengesi.
- **Maç & Turnuva Simülasyonu:** 2 kişilik modda penaltılara gidebilen tek maç, 4 kişilik modda lig usulü mini turnuva, dakika-dakika gol ve kurtarış özeti.
- **Ses Efektleri:** Dış dosya gerektirmeyen Web Audio API sentetik efektleri (tokmak, pey, anti-sniping uyarısı, düdük, gol).

## Kurulum ve Çalıştırma

Gereksinim: **Node.js 18+**

```bash
# Bağımlılıkları yükle
npm install

# Geliştirme sunucusunu başlat
npm run dev

# Üretim derlemesi (dist/)
npm run build

# Derlenen sürümü önizle
npm run preview
```

## Proje Yapısı

```text
src/
├── main.js              # Ekran yöneticisi ve canlı müzayede döngüsü
├── data/
│   ├── packs.js         # Çok kategorili paket kayıt sistemi
│   └── football.json    # 72 kişilik yerel futbolcu havuzu
├── game/
│   ├── engine.js        # Kurallar, bakiye kilidi, KL kontrolü, kimya hesabı
│   ├── bot.js           # Akıllı bot değerleme ve teklif motoru
│   └── simulator.js     # 2'li maç ve 4'lü lig turnuva simülatörü
├── services/
│   ├── sportsdb.js      # Opsiyonel ücretsiz TheSportsDB API + cache
│   └── sound.js         # Web Audio API ses efektleri
├── ui/
│   ├── homeView.js      # Ana ekran (paket/mod seçimi)
│   ├── auctionView.js   # Açık artırma sahnesi ve kilitli aksiyon dock'u
│   ├── squadView.js     # Dikey saha dizilimi ve formasyon ekranı
│   ├── resultView.js    # Skor, puan durumu ve maç özeti ekranı
│   └── icons.js         # SVG ikonlar, forma üretici ve format yardımcıları
└── styles/
    ├── tokens.css       # Renk ve tipografi değişkenleri
    ├── base.css         # Dikey mobil kabuk, butonlar ve animasyonlar
    └── components.css   # Ekran ve bileşen stilleri
```

## Yeni Bir Kategori Nasıl Eklenir?

1. `src/data/` altına yeni bir JSON dosyası ekleyin (ör. `basketball.json`). Her öğede `id`, `name`, `pos`, `rating`, `club`, `country`, `flag`, `colors` alanları yeterlidir.
2. `src/data/packs.js` içindeki `AUCTION_PACKS` dizisine yeni paketi tanımlayıp `available: true` yapın.
3. Yeni paket otomatik olarak ana ekranda seçilebilir hale gelir.

## Android APK Oluşturma

- **Otomatik (GitHub Actions):** `v1.0.1` gibi bir etiket (`git tag v1.0.1 && git push origin v1.0.1`) gönderdiğinizde `.github/workflows/android-apk.yml` otomatik olarak yeni APK dosyasını derler ve **Releases** sayfasına yükler.
- **Yerel olarak:**
  ```bash
  npm run android:apk
  ```
  Derlenen APK `android/app/build/outputs/apk/debug/app-debug.apk` konumunda oluşturulur.

