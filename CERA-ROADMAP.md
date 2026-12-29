# Cera yol haritası

Bu belge Cera'yı geliştiren ajan için yazıldı. İnsan için özeti şu: Cera notları ucuza saklıyor, ama hangisinin hâlâ doğru olduğunu bilmiyor ve ekli bir Türkçe sözcükle sorulunca bulamıyor. Sıradaki iş token kısmak değil, bu ikisi.

**Ajana:** Aşağıdakilerin hiçbirine inanma. İlk üç turdaki her madde, bugün kırmızı yanması gereken bir testle geliyor. Testi yaz, koş, kırmızıyı gör, sonra düzelt. Yeşil yanarsa madde yanlıştır; tabloya `çürüdü` yaz ve geç.

Bulgular `5caa0fb` (v0.1.0) kodu okunarak yapay zekâ ajanlarıyla çıkarıldı, çoğunu ayrı bir denetçi ajan çürütmeye çalıştı. Cera'nın kendisi çalıştırılmadı; puanlama, ayrıştırma ve kilit mantığı ayrı betiklerde yeniden yazılıp denendi. Satır numaraları o commit'e ait. Güvenlik notları burada yok, onların yeri `SECURITY.md`'deki özel kanal.

## 1. Çubuk nerede

Aynı senaryolar, boş bir kasada çalıştırılan [AvenoxBeyin](https://github.com/avenoxai/avenoxbeyin) 3.37.0 ile karşılaştırıldı. Cera sütunu koddan ve yeniden yazılan mantıktan geliyor. Senaryoları Cera'da hata ararken biz seçtik ve AvenoxBeyin kullanıyoruz, yani tarafsız bir kıyas değil. O yüzden tekrar komutları aşağıda.

| Senaryo | Cera v0.1.0 | AvenoxBeyin 3.37.0 |
|---|---|---|
| "Çağrı" ve "Ağrı" adlı iki proje | İkisi de `a-r` tabletine yazılır | İki ayrı not |
| "Üç" adlı proje | Hata, kaydedilemez | Kaydedilir |
| Karar MongoDB'den Postgres'e döndü, `veritabanı şema` aranıyor | Kapatılmış MongoDB önde (19,0'a karşı 4,3) | Yalnız Postgres gelir |
| Altı notta `ödemeyi`, `sertifikalar`, `kitabı`, `yedek`, `deployments`, `kupon` | 0/6 | 5/6 (`kupon` ile "indirim" eşleşmedi) |
| On notta "hangi ödeme sağlayıcısını kullanıyoruz ve neden" | On not eşit puanda, doğru karar en eskiyse onuncu | Tek sonuç, doğru karar |
| Not metni editörde elle düzeltildi | Tablet okunmaz, harita ve genel arama da düşer | Yeni metin bulunur |
| Bir dosyada git çakışması kaldı | Harita ve genel arama hata verir | Diğer notlar gelir, bozuk dosya adı ve satırıyla bildirilir |
| Metin emojinin ortasından kesilmiş geldi | `SAVED` der, tablet bir daha okunmaz | Yazmadan reddeder, yerini söyler |

Sekiz senaryonun sekizinde AvenoxBeyin önde. Fark özellik sayısından değil, iki tasarım kararından geliyor: not, insanın elle düzeltebildiği düz bir dosya; karar ise yerine geçeni bilen bir kayıt. Bugün tek bir ikinci beyin seçecek birine doğru cevap AvenoxBeyin.

**Cera'nın önde olduğu yerler de gerçek:** cevap başına token, dört araçlık küçük yüzey, yedi istemciye tek komutla bağlanma, görevi `received / working / release` ile sahiplenme ve konsol. Bunları kaybetmeden yukarıdaki tabloyu çevirirsen cevap değişir.

**İkisinin de çözemediği:** ajan eski kararı emekliye ayırmayı unutursa, iki sistemde de `ödeme sağlayıcısı` araması eskisini öne koyuyor. Burada öne geçmek mümkün (madde 3.2).

Kendin sına. AvenoxBeyin kurulu boş bir klasörde:

```sh
printf '%s' '{"source":"knowledge/mongo.md","text":"# Veritabanı\n\nVeritabanı şema kararı: MongoDB.","metadata":{"type":"decision","id":"mongo"}}' | python3 beyin.py note-create --file -
printf '%s' '{"source":"knowledge/postgres.md","text":"# Veritabanı\n\nPostgres kullanıyoruz.","metadata":{"type":"decision","supersedes":["mongo"]}}' | python3 beyin.py note-create --file -
python3 beyin.py context "veritabanı şema" --compact-json
```

## 2. Döngü

1. `npm ci && npm run test:dev` koş, sonucu ve `node scripts/measure-memory.mjs` çıktısını başlangıç olarak kaydet.
2. Sıradaki maddeyi al. Önce testi yaz ve kırmızı gör.
3. Testi yeşile çeviren en küçük değişikliği yap.
4. Kodu yazmayan ayrı bir ajana ver. Görevi onaylamak değil, düzeltmeyi kırmak.
5. Bütün testleri ve token ölçümünü koş. Token %5'ten fazla arttıysa ya geri al ya da karşılığında ne kazandığını yaz.
6. Alttaki tabloda durumu güncelle, tek maddeyi tek commit yap.
7. Tur bitince 1. bölümdeki tabloyu yeniden koş. Sonra aynı bölgede yeni hata ara; bulduğunu aynı biçimde tabloya ekle.

**Dur:** arka arkaya iki tur yeni ve doğrulanmış bulgu çıkmazsa. **Sahibine sor:** yalnız mevcut kullanıcı dosyalarının biçimi değişecekse, sürüm yayımlanacaksa ya da dışarıya bir iddia yazılacaksa. Gerisinde karar senin.

**Paralel çalış.** Önce `searchMemory`'yi `store.ts`'den `src/core/search.ts`'e davranışı değiştirmeden taşı; 1.056 satırlık dosya yoksa herkesi sıraya sokar. Ardından dört şerit birbirine değmeden ilerler, her biri ayrı worktree'de:

| Şerit | Dosyalar | Maddeler |
|---|---|---|
| Kurulum | `integrator/agents.ts`, `cli.ts` | 1.1, 1.7 |
| Depo | `store.ts`, `format.ts`, `lock.ts`, `heat.ts` | 1.2–1.6, 2.4, 3.1–3.3, 3.5 |
| Arama | `search.ts`, `concepts.ts`, `resume.ts` | 2.1–2.3, 2.5 |
| Ölçüm | `scripts/`, `tests/`, `mcp/server.ts` | 3.4, 4.1–4.5 |

## 3. İşler

| # | İş | Önem | Durum |
|---|---|---|---|
| 1.1 | Codex ayarları siliniyor | kritik | açık |
| 1.2 | Türkçe adlar çakışıyor | yüksek | açık |
| 1.3 | Tek bozuk tablet her şeyi durduruyor | yüksek | açık |
| 1.4 | Yarım emoji tableti kilitliyor | orta | açık |
| 1.5 | Bayat kilit | orta | açık |
| 1.6 | Silinen notun başı günlükte kalıyor | orta | açık |
| 1.7 | Yorumlu JSON'da kaldırma çalışmıyor | orta | açık |
| 2.1 | Ekli sözcük bulunmuyor | yüksek | açık |
| 2.2 | "Hangi, ve, neden" konuyla aynı puanda | yüksek | açık |
| 2.3 | Sorgunun 120 karakterden sonrası atılıyor | düşük | açık |
| 2.4 | İlk altı proje hiç soğumuyor | orta | açık |
| 2.5 | Kalıcı kurallar özetten düşüyor | orta | açık |
| 3.1 | Eski karar yenisinin önüne geçiyor | yüksek | açık |
| 3.2 | Türsüz düzeltme kayboluyor | yüksek | açık |
| 3.3 | Notun kaynağı yok | yüksek | açık |
| 3.4 | Kaydetmek ajanın hatırlamasına kalmış | yüksek | açık |
| 3.5 | Sessiz başarısızlıklar | düşük | açık |
| 4.1 | Hafıza işe yarıyor mu, ölçülmüyor | yüksek | açık |
| 4.2 | Arama sınavının cevapları sözlükte | orta | açık |
| 4.3 | Token karşılaştırması kısa notla yapılmış | orta | açık |
| 4.4 | Tasarruf göstergesi yanlış yönü gösteriyor | orta | açık |
| 4.5 | Belge ve paket vaatleri | düşük | açık |

### Tur 1: Hiçbir şey kaybetme

**1.1 Codex ayarları siliniyor** · `src/integrator/agents.ts:214`
Codex, `codex mcp add` ile gelen yeni tabloyu cera tablosunun hemen ardına, `# cera:end` satırından önce yazıyor. İkinci `cera init` ya da `cera unlink` iki işaretin arasını toptan siliyor. Kullanıcının MCP sunucusu, blok dosyanın sonundaysa `[features]` tablosu da uyarısız gidiyor. Gerçek Codex CLI ile denendi. `.cera.bak` yalnız ilk seferde alındığı için kurtarmıyor.
- *Kırmızı test:* codex'i bağla, `# cera:end` önüne `[mcp_servers.yeni]` ve `[features]` ekle. Bir kolda yeniden bağla, öbür kolda kaldır. İki kolda da ikisi durmalı.
- *Yön:* yorum işaretlerine silme yetkisi verme, yalnız `mcp_servers.cera` tablosunu ve alt tablolarını çıkar. Her yazmadan önce taze yedek al.

**1.2 Türkçe adlar çakışıyor** · `src/core/format.ts:22`
`slugify` ASCII dışındaki harfleri atıyor. "Çağrı" ve "Ağrı" `a-r` oluyor, "Ödeme" `deme`, "Üç" ise hata. MCP'den kaydeden ajan cevapta yalnız `SAVED a-r` görüyor, başka projenin tabletine yazdığını anlamıyor. Çözüm elinde: `normalizeForSearch` bu harfleri zaten doğru sadeleştiriyor.
- *Kırmızı test:* "Çağrı", "Ağrı", "Ödeme", "Üç" adlarıyla dört kayıt dört ayrı tablet üretmeli.
- *Yön:* önce sadeleştir, sonra süz. Eski adla oluşmuş dosyalar bulunmaya devam etmeli; bunun için de test yaz.

**1.3 Tek bozuk tablet her şeyi durduruyor** · `src/core/store.ts:190`, `230`, `310`, `568`
Bir dosyada elle değişen tek harf haritayı, genel aramayı, konsolu, `cera doctor`'ı ve yeni tablet açmayı düşürüyor. Bozuk tablet konsoldan silinemiyor da. Boş dosya ise tersine, hiç uyarı vermeden haritadan kayboluyor.
- *Kırmızı test:* `saglam` ve `bozuk` tabletleri aç, `bozuk.md` içinde `## Entries` altındaki metni değiştir. `getMap()` ve `searchMemory()` `saglam`'ı döndürmeli, `bozuk`'u adıyla bildirmeli. Yeni tablete kayıt çalışmalı.
- *Yön:* listelemede hatayı tablet başına yakala. Tek tablete doğrudan erişimdeki katı davranış kalsın. Sonraki adım: elle düzenlemeyi hata saymak yerine kabul edip özeti yenileyen açık bir yol.

**1.4 Yarım emoji tableti kilitliyor** · `src/core/format.ts:114`
Tek satırlık notta eşsiz vekil karakter (`\ud83e`) varsa özet bellekteki metinden, dosya ise U+FFFD ile yazılıyor. Kayıt başarılı görünüyor, sonraki her okuma hata.
- *Kırmızı test:* `"build geçti \ud83e"` kaydet, yeni bir `CeraStore` ile oku. Ya kayıt reddedilmeli ya da metin birebir dönmeli.
- *Yön:* girişte reddet ya da `jsonEntries` yoluna sok. `toWellFormed()` Node 18'de yok.

**1.5 Bayat kilit** · `src/core/lock.ts:65`, `26`
PID başka bir sürece geçtiyse ölü kilit sonsuza dek canlı sayılıyor. Aynı dizin konteynerden de kullanılıyorsa canlı kilit çalınıyor. Bayat kilidi okuyup silmek de atomik değil: kilit sahibi öldürülürken 7 süreç bekletilen 300 turun 6'sında onaylanmış bir not kayboldu. Bayat kilit yokken kayıp hiç görülmedi.
- *Kırmızı test:* kilit dosyasına kendi PID'ini ve üç gün önceki zamanı yaz. `getTablet` 2 saniyede dönmeli; bugün 8 saniye sonra hata veriyor.
- *Yön:* belirtece açılış kimliği ve süreç başlangıç zamanı ekle, devralmayı `rename` ile atomik yap.

**1.6 Silinen notun başı günlükte kalıyor** · `src/core/store.ts:718`, `949`
"Permanently delete" sonrası her tek notun ilk 64 karakteri `activity.jsonl` içinde duruyor. Tek bir notu silmenin yolu da yok.
- *Kırmızı test:* `ornek-deger-123` içeren tableti sil, Cera dizinindeki bütün dosyalarda ara. Hiçbirinde çıkmamalı.
- *Yön:* günlüğe metin değil not kimliği yaz, bir `forget` komutu ekle.

**1.7 Yorumlu JSON'da kaldırma çalışmıyor** · `src/integrator/agents.ts:175`, `343`
Ayar dosyasında yorum varsa Cera "bağlı değil" diyor, `unlink` sessizce 0 ile çıkıyor, istemci ise Cera'yı başlatmayı sürdürüyor. `init` aynı dosyada durunca sıradaki ajanlar da bağlanmıyor.
- *Kırmızı test:* yorumlu `settings.json` içinde cera varken `unlinkAgent` ya girdiyi silmeli ya da açık hata vermeli.
- *Yön:* üç durumu ayır: bağlı, bağlı değil, okunamadı. Her ajanı kendi hatasıyla işle.

### Tur 2: Doğru notu bul

**2.1 Ekli sözcük bulunmuyor** · `src/core/store.ts:292`
Eşleşme yalnız not sözcüğü sorguyla başlıyor ya da onu içeriyorsa var. Nota "ödeme" yazılıp `ödemeyi` aranınca sonuç sıfır ve cevap "no matching notes in tablets or archive". Bunu okuyan ajan kararı yeniden verir.
- *Kırmızı test:* "Ödeme sağlayıcısı iyzico", "Kitap modülü Postgres kullanıyor", "Müşteri kaydı Supabase'de" notlarında `ödemeyi`, `kitabı`, `müşteriler` ilk sırada bulmalı. `iade` sorgusunun "Dönüşüm"ü getirmeme testi yeşil kalmalı.
- *Yön:* tam eşleşmeden düşük puanla çift yönlü kök eşleşmesi, sonda p/b, t/d, k/ğ yumuşaması. Sıfır sonuçta daha kısa kök ya da `~` aramasını öner.

**2.2 "Hangi, ve, neden" konuyla aynı puanda** · `src/core/store.ts:293`
Her terim sabit 3,5 puan. Doğal bir soruda içinde yalnız "ve" geçen yeni notlar doğru kararla eşitleniyor, eşitlikte yeni olan öne geçiyor. Tür ve ajan adı da aranan metne karışıyor: `cursor pagination`, cursor'ın yazdığı ilgisiz notu getiriyor.
- *Kırmızı test:* bir ödeme kararı, ardından içinde "ve" geçen dokuz kısa not. "hangi ödeme sağlayıcısını kullanıyoruz ve neden" sorgusunun ilk sonucu karar olmalı.
- *Yön:* terimi seyrekliğiyle çarp (IDF). Bütün notlar zaten okunduğu için ek maliyeti az. Tür ve ajanı ayrı filtre yap.

**2.3 Sorgunun 120 karakterden sonrası atılıyor** · `src/core/store.ts:264`
- *Kırmızı test:* "Kuruş yuvarlama: bankacı yuvarlaması" notunu, "kuruş" sözcüğü 130. karakterden sonra geçen bir soruyla bul.
- *Yön:* kesmeyi yalnız ekrana basılan metne uygula.

**2.4 İlk altı proje hiç soğumuyor** · `src/core/store.ts:700`, `src/core/heat.ts:32`
Yeni tablet otomatik yuva alıyor, yuvalı tablet 65°'nin altına inmiyor. Bir yıl dokunulmayan altı proje haritanın başında kalırken bugünkü yedinci proje uzun özetlerde ikinci sayfaya düşüyor.
- *Kırmızı test:* 110 karakter özetli altı tableti 700 gün geriye al, yedinciyi bugün yaz. Yedinci ilk sayfada ve eskilerden önce olmalı.
- *Yön:* ısı tabanını yalnız kullanıcının elle taktığı tablete ver, haritayı son dokunuşa göre sırala.

**2.5 Kalıcı kurallar özetten düşüyor** · `src/core/resume.ts:11`
Profilden yalnız son dört not, toplam 180 karakter geliyor. "Ana dala asla doğrudan push yapma" ikinci sırada yazıldıysa ajan onu görmüyor, eksik olduğunu da bilmiyor.
- *Kırmızı test:* yedi kural yaz. Kısa özet ikinciyi göstermeli ya da kaç kuralın gizli kaldığını söylemeli.
- *Yön:* yeniliğe değil önceliğe göre seç, sığmayanı `+4 preferences: cera_open("profile")` diye bildir.

### Tur 3: Neyin doğru olduğunu bil

Cera'yı not defterinden hafızaya çeviren tur bu. En çok zamanı buraya ayır.

**3.1 Eski karar yenisinin önüne geçiyor** · `src/core/store.ts:699`, `src/core/format.ts:90`
`resolveId` ile kapatılan not, yer açmak için arşive inen notla aynı etiketi taşıyor. Aktif satırlarda tarih de yok; iki kararı yan yana gören ajan hangisinin geçerli olduğunu çıkaramıyor. `focus.test.ts:109` bugün kapatılmış notun öne gelmesini bekliyor, bilinçli olarak değişmeli.
- *Kırmızı test:* "Veritabanı MongoDB, şema esnek kalsın diye" kararını Postgres kararıyla kapat. `veritabanı şema` aramasında Postgres ilk gelmeli, MongoDB satırı `superseded by #id` demeli.
- *Yön:* karara `supersedes` alanı ekle, eskisine `supersededBy` yaz, sıralamada aşağı it, her satıra kısa tarih bas. Arşive inmiş karar da emekliye ayrılabilmeli.

**3.2 Türsüz düzeltme kayboluyor** · `src/core/store.ts:60`, `682`
Tür yazılmazsa not `fact` sayılıyor: özeti değiştirmiyor, taşmada ilk o gidiyor. Stripe kararı, türsüz "artık iyzico" notu ve ardından sıradan bir not yazıldığında kısa özet yalnız Stripe'ı gösteriyor.
- *Kırmızı test:* bu üç kayıttan sonra `resumeTablet` çıktısında iyzico geçmeli.
- *Yön:* kayıt anında aynı konuda aktif karar varsa cevapta kimliğiyle göster: "bu, #id kararını değiştiriyor mu?" Ajan unutsa da sistem sorsun. 1. bölümdeki ortak zayıflığı bu çözer.

**3.3 Notun kaynağı yok** · `src/core/types.ts`
Kullanıcının söylediği, ajanın tahmin ettiği ve testle doğrulanan şey aynı ağırlıkta duruyor. Bir ajanın yanlış tahmini ertesi gün öbür ajanın gerçeği oluyor.
- *Kırmızı test:* `source: "user" | "inferred" | "verified"` ve isteğe bağlı `ref` (dosya, commit, bağlantı) kaydedilip aramada görünmeli. Çelişen iki notta kullanıcının sözü, daha yeni bir tahminin önünde gelmeli.

**3.4 Kaydetmek ajanın hatırlamasına kalmış** · `src/mcp/server.ts:11`
Sunucu MCP `instructions` göndermiyor. Claude Desktop ve Windsurf'e kural dosyası da yazılmıyor, yani yedi istemcinin ikisi ne zaman kaydedeceğini hiç duymuyor.
- *Kırmızı test:* `initialize` cevabında ne zaman kaydedileceğini söyleyen kısa bir `instructions` olmalı.
- *Yön:* sonra kancası olan istemcilerde (Claude Code, Codex) oturum açılışında kısa özeti kendiliğinden ver, iş bitince kaydı hatırlat. Kancasız sürümle arasındaki farkı 4.1 ölçsün.

**3.5 Sessiz başarısızlıklar** · `src/core/store.ts:615`, `692`
`cera_save` cevabındaki `demo#0123…` biçimi `resolveId` olarak geri verilince eşleşmiyor ve kimse söylemiyor. Mühürlü tablete MCP'den yazmak da mührü habersiz açıyor.
- *Kırmızı test:* Cera'nın bastığı her kimlik biçimi `resolveId` olarak çalışmalı, bulunamayan kimlik cevapta yazmalı, açılan mühür bildirilmeli.

### Tur 4: Kanıtla

**4.1 Hafıza işe yarıyor mu, ölçülmüyor**
Bütün ölçümler token sayıyor. Asıl soru şu: hafıza sayesinde ajan işi doğru yaptı mı?
- *Yap:* `scripts/eval-agent.mjs`, 12 senaryo, ikişer oturum. İlk oturumda bilgi iş arasında geçer, "kaydet" denmez. İkinci oturum yeni süreçtir ve bilgi olmadan yanlış yapılacak bir iş verir. Dağılım: 3 tercih, 3 karar, 2 değişen karar, 2 tuzak, 1 görev devri, 1 "bunu kaydetme".
- *Kollar:* hafızasız, düz `NOTES.md`, Cera, kancalı Cera. Her biri üç tekrar.
- *Ölç:* kaydedildi mi, bulundu mu, iş doğru bitti mi. Baş gösterge **başarılı iş başına token** olsun. Cera düz `NOTES.md`'yi geçemiyorsa bunu README'ye yaz.

**4.2 Arama sınavının cevapları sözlükte** · `src/core/concepts.ts:4`
"0/6 → 6/6" sonucundaki altı soru, eşanlam listesinin ilk altı satırı ve aynı sırada.
- *Yap:* 60 not, 60 sorgu; koda bakmayan ayrı biri hazırlasın. Yarısını sakla. Ekli sözcük, sözlük dışı eşanlam, TR→EN, uzun soru ve cevabı olmayan sorgu bulunsun. Eşik: ekli sözcükte recall@8 ≥ 0,8, cevapsızda boş dönme ≥ 0,9.

**4.3 Token karşılaştırması kısa notla yapılmış** · `scripts/compare-memory.mjs:211`
Test notları 121–124 karakter, önizleme 160. Notlar 200 karakter olunca tam metin için ikinci çağrı gerekiyor; yeniden yazılan hesapta arama maliyeti 3.042'den 8.325 tokena çıkıyor.
- *Yap:* 120, 200, 400 ve 900 karakterde ayrı satır ver, ek okumayı bütün sistemlerde say.

**4.4 Tasarruf göstergesi yanlış yönü gösteriyor** · `src/tests/cera.test.ts:126`
Boş depoda harita istemek %88 tasarruf sayılıyor, en verimli çağrı olan `=` cevabı ise sıfır. Test de sabitlerden gelen bu oranı en az %80 diye kilitliyor.
- *Yap:* büyük rakamı zaten tuttuğun gerçek sayaca (`stats.mcp`) bağla. Sayı gerektiğinde eksiye de insin.

**4.5 Belge ve paket vaatleri**
`SECURITY.md` konsolun dışarı bağlanmadığını söylüyor, `public/index.html:8` Google Fonts yüklüyor; yazı tiplerini depoya al. `package.json` Node 18.18 diyor, CI yalnız 22'yi sınıyor. Belgelerdeki eski sürüm kodları depoda yok.

## 4. Dokunma

Bunlar iyi yapılmış. Düzeltme uğruna bozulursa geri al.

- `history.ts:37-80` yarıda kesilen arşivlemeyi geri sarıyor, testi süreci gerçekten öldürüyor.
- `resume.ts:49` emin olmadığında boş fark uydurmuyor, `RESET` diyor.
- `store.ts:1051` sayaç hatası, tamamlanmış kaydı başarısız göstermiyor.
- `public/shared.js:3` konsola giden metin kaçırılıyor.
- `concepts.ts` genel aramada eşanlamı tam sözcükle sınırlıyor.
- `CERA-COMPARISON.md` Cera'nın kaybettiği yerleri de yazıyor. Bu dürüstlüğü 4.1'de de koru.

## 5. Bitti sayılması

1. bölümdeki sekiz satırın sekizi yeşil, 4.1'de Cera düz `NOTES.md`'yi geçiyor ve cevap başına token başlangıçtan en fazla %10 yukarıda. O gün karşılaştırmayı yeniden yapalım.
