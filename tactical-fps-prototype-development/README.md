# OUTPOST

Türkçe, tek cihazda çalışan 5v5 taktiksel FPS. Bir insan oyuncu, dört takım arkadaşı ve beş rakip bot vardır; yalnızca **Rekabetçi** mod bulunur. React arayüzü, Three.js sahneleri, TypeScript maç simülasyonu ve Vite ile dağıtım. Çevrim içi sunucu, uzak hesap veya gerçek para işlemi yoktur.

## Kurulum

1. Node.js 20.19+ veya 22.12+ ve npm kur. Proje kökünde `npm ci` çalıştır.
2. `npm run dev` ile geliştirme sunucusunu başlat ve terminaldeki adresi WebGL 2 destekli tarayıcıda aç. Görseller ve yazı tipleri yereldir.
3. **Oyna** ekranında takım ve bot zorluğunu seçip **Maça Başla** düğmesine bas. Rekabetçi maç 13 galibiyete kadar sürer; başlangıç bütçesi $800 ve tabanca raundudur.
4. Üretim için `npx tsc --noEmit` ve `npm run build` çalıştır. `npm run preview` ile sonucu dene. Sunucuya **dist klasörünün tamamını** koy (`dist/index.html`, `dist/art/`, `dist/mark.svg`). `file://` yerine HTTP üzerinden çalıştır.

## Özellikler ve Arayüz

- **Ana Menü & Alt Bar:** Üstte **Oyna / Envanter / Mağaza / Ayarlar** sekmeleri, sağda kredi bakiyesi ve profil; alt barda yalnızca **Tam ekran** butonu bulunur.
- **Profil & Vitrin:** Kullanıcı adı düzenleme, 8 taktiksel avatar/amblem seçimi ve envanterdeki açık skinler arasından seçilen 1 **Vitrin Skini** (profil kartında ve lobi 3B sahnesinde sergilenir). Tüm tercihler `localStorage` (`outpost.player.v3`) içinde saklanır.
- **Nadirlik Sistemi ve Skin Havuzu:** 6 nadirlik kademesinde toplam 97 koleksiyon skini (`50 Nadir`, `25 Süper Nadir`, `12 Epic`, `6 Efsanevi`, `3 Mitik`, `1 Elite`) ve 5 standart silah görünümü.
- **Mitik & Elite 3B Geometri:** 3 Mitik (*İfrit Reaktörü*, *Kutup Prizması*, *Güneş Mızrağı*) ve 1 Elite (*Hükümdar Protokolü*) skini özel kabartma plakalar, kanatçıklar, optik modüller ve hareketli/parlayan 3B jiroskopik çekirdek geometrisi içerir.
- **Envanter & Mağaza (3B Kasalar):** Envanterde 5 temel silah standart halleriyle listelenir; silaha tıklanınca tüm nadirlikleri ve kilitli/açık durumlarını gösteren skin penceresi açılır. Mağazada **Öncü Operasyon Kasası** ve **Çöl Fırtınası Kasası** canlı 3B model olarak sergilenir; açıldığında kapak menteşesi, yükselen ışık huzmesi, parçacıklar ve yükselen 3B silah modeli animasyonu oynar. Maç içinde skin değiştirilemez.
- **HUD, Öldürme Akışı & Efektleri:** Sade HUD (can/zırh, mermi, mini harita, skor/süre, nişangah) korunur. Öldürme bilgisi **yalnızca sağ üstteki kill feed** panelinde görünür: silaha/türe göre renklenen, alt alta sıralanan satırlar 4,8 saniye sonra yumuşakça kaybolur. Rakip elendiğinde hedefin konumunda 3B şok dalgası + kıvılcım patlaması tetiklenir; ekran ortasında ayrıca bir isim yazısı çıkmaz.
- **Kasa Eşikleri:** Açılan toplam kasa sayısı sessizce (`localStorage`) takip edilir; Efsanevi 15., Mitik 25. ve Elite 35. kasa ile devreye girer. Eşiği açılmamış nadirlikler havuzdan çıkar ve payları kalan nadirliklere orantılı dağıtılır. Bu kural hiçbir arayüz/metinde gösterilmez.
- **Gerçekçi Taktiksel Ses:** `AudioEngine`, dinamik sıkıştırıcı ve doygunluk devresi ile tok balistik ateşleme, gecikmeli kovan düşüşü, bot adımları, taktiksel C4 nabzı, düşük frekanslı öldürme teyidi ve mekanik kasa açılma sesleri üretir.
- **Taktiksel Takım AI & Raund Başı C4:** T ve CT botları her raund önceki raunddan farklı çoklu koridor stratejileri (A Long Pincer, A Catwalk Split, B Tunnel Exec, B Mid Split, Mid Adaptive; CT 2-1-2, 3-1-1, 1-1-3, Aggro Mid) seçer. Her raund başında T takımından birine otomatik olarak C4 verilir; taşıyıcı mini haritada ve 3B sırt çantasıyla görünür, T takımı taşıyıcıyı korur ve öldüğünde C4’ü geri alır.
- **Ayarlar & Multi-Touch:** Genel tercihler ile özelleştirilebilir **Tuş Atamaları** (fare düğmeleri dahil, çakışma korumalı) `localStorage`'a kaydedilir. Mobil ekranlarda `TouchPad` bağımsız pointer kimlikleriyle aynı anda hareket, bakış ve basılı ateş sağlar.

## Klasör Yapısı

| Kaynak | Görev |
| --- | --- |
| `src/game/progression/skinCatalog.ts` | 6 nadirlik kademesinde 97 skin tanımı ve 3B geometri işaretleri |
| `src/game/progression/avatars.ts` | 8 profil logosu / taktik amblem seti |
| `src/game/progression/catalog.ts`, `PlayerStore.ts` | 2 kasa tanımı, düşme oranları, profil, avatar, vitrin skini, kilit/açık skinler ve ayar kaydı |
| `src/game/render/CaseScene3D.ts` | Mağaza 3B kasa önizlemesi ve menteşeli kapak + ışık huzmeli 3B kutu açılış sahnesi |
| `src/game/render/ItemThumbnailCache.ts` | Tek WebGL bağlamlı ortak 3B skin önizleme önbelleği |
| `src/game/weapons/WeaponModels.ts`, `WeaponViewModel.ts`, `SkinGenerator.ts` | Detaylı 3B silah/bıçak modelleri (katmanlı gövde, oyuk tetik korkuluğu, namlu ağzı, dürbün/nişangâh), 14 prosedürel PBR desen ve Mitik/Elite 3B eklentiler |
| `src/game/weapons/killFeedTheme.ts`, `src/components/KillFeed.tsx` | Silah türüne/kimliğine göre renklenen sağ üst öldürme akışı (4,8 sn otomatik silinme, en fazla 5 satır) |
| `src/game/core/AudioEngine.ts` | Gerçekçi, tok ve taktiksel Web Audio sentezleyicisi |
| `src/game/ai/Behavior.ts`, `NavField.ts`, `BotManager.ts` | Çoklu rota taktik AI, takas/çapraz ateş ve her raund C4 taşıyıcı yönetimi |
| `src/game/entities/EffectsManager.ts` | Mermi izi, darbe izi, kask kıvılcımı, 3B öldürme şok dalgası ve C4 |
| `src/components/lobby/Shop.tsx`, `Inventory.tsx`, `Keybindings.tsx` | 3B Mağaza, 97-skin seçim penceresi ve tuş atama arayüzleri |
| `src/components/HudOverlay.tsx`, `TouchPad.tsx`, `BuyMenu.tsx` | Sadeleştirilmiş HUD, öldürme bildirimi, C4 göstergesi ve çoklu dokunma kontrolleri |

## Doğrulama

- İlk test kurulumunda `npx playwright install chromium --only-shell` (Linux'ta gerekirse `--with-deps`) çalıştır.
- `node tools/verify.mjs` tüm akışları (sadeleştirilmiş lobi, profil logo/isim/vitrin kaydı, 97 skin dağılımı ve Mitik/Elite 3B geometrisi, 3B mağaza ve kasa açılımı, envanter kilit/açık uyumu, tuş atamaları, çoklu rota bot AI + raund başı C4 + A/B hedefi, temiz HUD + öldürme efekti ve mobil çoklu dokunma) doğrular.
