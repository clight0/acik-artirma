# Açık Artırma

Mobil öncelikli (dikey / portrait), çok kategorili canlı **açık artırma ve kadro kurma** oyunu. İlk aktif paket olan **Futbol** ile 11'ini kur, kulüp/ülke kimyasını yakala ve simüle edilmiş maçta ya da 4'lü lig turnuvasında şampiyon ol!

## İndir (Android APK)

- **Son Sürüm APK:** [En son sürümü indir (GitHub Releases)](https://github.com/clight0/acik-artirma/releases/latest) (`acik-artirma-vX.Y.Z.apk`)
- **Tüm Sürümler:** [GitHub Releases](https://github.com/clight0/acik-artirma/releases)

> Kurulum: APK dosyasını Android telefonunuza indirdikten sonra dokunarak kurun. İlk kurulumda tarayıcı/dosya yöneticisi için *"Bilinmeyen uygulamalara izin ver"* onayını vermeniz gerekebilir.

## Özellikler

- **Genişletilebilir Kategori Mimarisi:** `src/data/packs.js` sayesinde oyun yalnızca futbolla sınırlı değildir. İleride Basketbol, Sinema, Espor gibi yeni paketler yalnızca bir JSON havuzu eklenerek oyuna dahil edilebilir.
- **4 Farklı Oyun Modu:**
  - **Bot Karşı (2 Kişi):** Siz vs akıllı yapay zeka
  - **Aynı Cihaz (2 Kişi · Yatay):** Otomatik yatay ekran, sol tarafta 1. oyuncu, sağ tarafta 2. oyuncu, ortada oyuncu fotoğrafı ve adı
  - **4'lü Masa (4 Kişi):** Siz + 3 farklı stile sahip bot
  - **4'lü Aynı Cihaz (4 Kişi):** 4 arkadaş Pass & Play
- **Esnek Müzayede Kuralları:**
  - **20 TL bütçe limiti & rezerv kilidi:** Her oyuncu 20 TL bütçe ile başlar. Kalan boş kadro yeri × `0.50 TL` rezerv olarak kilitlenir, böylece herkes 11 kişilik kadrosunu tamamlayabilir. Hızlı artış butonlarıyla (`+0.50`, `+1`, `+3`, `+5`) teklif verebilirsiniz.
  - **Süre kısıtlaması yok:** Tur baskısı olmadan istediğiniz kadar düşünüp teklif verebilir, diğer taraf `PAS` geçtiğinde veya `Sat` tokmak butonuna basıldığında oyuncu satılır.
  - **11 Kişilik Kadro & Zorunlu Kaleci:** Her oyuncu en az `1 KL` olmak üzere 11 oyuncu alır.
- **Ücretsiz API + Çevrimdışı Öncelikli:**
  - Yerel `src/data/football.json` havuzunda 72 futbolcu (KL/DEF/ORT/FOR, 65–95 reyting) bulunur; internet olmadan eksiksiz çalışır.
  - İsteğe bağlı **hibrit ücretsiz API entegrasyonu** (**TheSportsDB** şeffaf PNG cutout + **Wikipedia EN/TR REST API** yedeği, kayıt/anahtar gerektirmez) açık olduğunda gerçek oyuncu portrelerini çeker, isim doğrulaması ile yanlış eşleşmeleri eler ve `localStorage` üzerinde önbellekler. Hız limiti veya çevrimdışı durumda otomatik olarak kulüp renkli vektör forma görünümüne düşer.
- **Kadro & Saha Dizilimi:** SVG futbol sahası üzerinde formasyon görünümü, ortalama güç, kulüp/ülke kimya puanı ve pozisyon dengesi.
- **Maç & Turnuva Simülasyonu:** 2 kişilik modda penaltılara gidebilen tek maç, 4 kişilik modda lig usulü mini turnuva, dakika-dakika gol ve kurtarış özeti.
- **Ses Efektleri:** Dış dosya gerektirmeyen Web Audio API sentetik efektleri (tokmak, pey, düdük, gol).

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
├── main.js              # Ekran yöneticisi, yön geçişi ve müzayede döngüsü
├── data/
│   ├── packs.js         # Çok kategorili paket kayıt sistemi
│   └── football.json    # 72 kişilik yerel futbolcu havuzu
├── game/
│   ├── engine.js        # Kurallar, 20 TL bütçe limiti, rezerv kilidi, KL kontrolü, kimya hesabı
│   ├── bot.js           # Akıllı bot değerleme ve teklif motoru
│   └── simulator.js     # 2'li maç ve 4'lü lig turnuva simülatörü
├── services/
│   ├── orientation.js   # Android Capacitor & web yatay/dikey yön yöneticisi
│   ├── sportsdb.js      # Opsiyonel ücretsiz TheSportsDB API + cache
│   └── sound.js         # Web Audio API ses efektleri
├── ui/
│   ├── homeView.js      # Ana ekran (paket/mod seçimi)
│   ├── auctionView.js   # Standart ve 2 kişilik yatay bölünmüş açık artırma sahnesi
│   ├── squadView.js     # Saha dizilimi ve formasyon ekranı
│   ├── resultView.js    # Skor, puan durumu ve maç özeti ekranı
│   └── icons.js         # SVG ikonlar, forma üretici ve format yardımcıları
└── styles/
    ├── tokens.css       # Renk, tipografi ve güvenli alan değişkenleri
    ├── base.css         # Mobil ve yatay kabuk, butonlar ve animasyonlar
    └── components.css   # Ekran ve bileşen stilleri
```

## Yeni Bir Kategori Nasıl Eklenir?

1. `src/data/` altına yeni bir JSON dosyası ekleyin (ör. `basketball.json`). Her öğede `id`, `name`, `pos`, `rating`, `club`, `country`, `flag`, `colors` alanları yeterlidir.
2. `src/data/packs.js` içindeki `AUCTION_PACKS` dizisine yeni paketi tanımlayıp `available: true` yapın.
3. Yeni paket otomatik olarak ana ekranda seçilebilir hale gelir.

## Android APK Oluşturma

- **Otomatik (GitHub Actions):** `main` dalına her push yaptığınızda veya `v1.1.0` gibi bir etiket (`git tag v1.1.0 && git push origin v1.1.0`) gönderdiğinizde `.github/workflows/android-apk.yml` otomatik olarak yeni APK dosyasını derler ve **GitHub Releases** sayfasında `Latest` olarak yayınlar.
- **Yerel olarak:**
  ```bash
  npm run android:apk
  ```
  Derlenen APK `android/app/build/outputs/apk/debug/app-debug.apk` konumunda oluşturulur.


