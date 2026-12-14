# Orca Siri bridge

Talk to your [Orca](https://github.com/stablyai/orca) chats with Siri: give a task, hear a short
summary of the reply, keep talking.

**[English](#english)** · **[Türkçe](#türkçe)**

## English

**Status:** experimental. Both the Turkish and the English shortcuts have been tried on an iPhone
(iOS 17) and work. Not tried in CarPlay. The bridge has only been run on Windows. Not affiliated
with Orca or Stably.

### Requirements
- Windows, Orca, Node 24
- Tailscale, with the computer and the iPhone on the same account
- A signed-in Claude CLI (used to summarize replies)

### 1. Computer
```
npm start
```
It prints the two values the phone needs: **Address** and **Key**.
The key is a password: do not share it.

Once, in an **administrator** PowerShell (allows Tailscale devices only):
```
New-NetFirewallRule -DisplayName "Orca Siri bridge" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765 -RemoteAddress 100.64.0.0/10
```

If Claude or Orca is installed elsewhere, set the `CLAUDE_BIN` and `ORCA_BIN` environment
variables to the `.exe` paths.

### 2. iPhone
Create a shortcut in the Shortcuts app, name it **Orca Assistant**, and build it like this:

<img src="docs/images/shortcut-en.png" width="900" alt="The Orca Assistant shortcut, action by action. The same steps are written out below.">

```
URL: <Address>
Text: <Key>
Repeat 10 times
   Ask for Input (Text): What should I do?
   Get Contents of URL: URL/ask
       Method: POST
       Header: Authorization = Bearer <the Text above>
       Request Body (JSON): text = Provided Input
   Get Dictionary Value: say  in  Contents of URL
   Speak Text: Dictionary Value      (Wait Until Finished on, Language English)
   Get Dictionary Value: done  in  Contents of URL
   If Dictionary Value has any value
      Stop This Shortcut
   End If
End Repeat
```
`text`, `say` and `done` are lowercase.

To share your copy, first replace the address and key with `http://100.x.y.z:8765` and `KEY`,
then add the two questions marked **C** in the picture. Check that the `Authorization` header
holds the Text variable, not your key.

### 3. Using it
Say "Hey Siri, Orca Assistant", then talk.

| You say | What happens |
|---|---|
| a task | it is sent to the chat; if it finishes within 15 seconds you hear a summary |
| "status" | the session's status is read; nothing is sent |
| "stop", "that's all", "goodbye" | the shortcut ends |

**Which chat?** Say the project name: "in the billing project, run the tests". The first words of
a long name are enough ("team up" for `team-up-phase-2x90`), and a workspace name or chat title
works too. Without a name it is the chat you **sent to last**, and if you have not sent anything
yet, the most recently updated one. After restarting the bridge, say the name in your first
sentence. If your sentence opens with a project that has no open chat, nothing is sent and you
hear the open projects. The reply starts with the name of the chat that got the message.

**Which agents?** Any agent Orca shows as a chat (Claude, Codex and others), whatever model it
uses. It has been tried with Claude only. Terminal sessions are not supported.

### API
Every request needs `Authorization: Bearer <key>`. The route picks the language of the reply.

| | English | Turkish |
|---|---|---|
| Greeting | `GET /hello` | `GET /merhaba` |
| Status | `GET /status` | `GET /durum` |
| Send | `POST /ask` `{"text": "..."}` | `POST /sor` `{"metin": "..."}` |
| Reply | `{"say": "..."}` | `{"soyle": "..."}` |
| Chat closed | adds `"done": "yes"` | adds `"bitti": "evet"` |

To add a language, add an entry to `src/languages.mjs`.

### Good to know
- Siri can run shortcuts on a locked phone: anyone near your phone can give the agent work.
- A message you send lets the agent do whatever the session's permissions allow. The bridge
  never approves a permission prompt.
- To summarize, the last 6000 characters of the reply go to Anthropic through `claude -p` and
  count against your usage. If that fails, the first two sentences of the reply are read.
- The connection is HTTP; Tailscale provides the encryption.
- The computer must be awake with Orca and the bridge running. Only chats on that computer are
  supported.

### Tests
```
npm test
```

### License
[MIT](LICENSE)

---

## Türkçe

[Orca](https://github.com/stablyai/orca) sohbetlerinle Siri üzerinden konuş: iş ver, cevabın kısa
özetini dinle, konuşmaya devam et.

**Durum:** deneysel. Türkçe ve İngilizce kestirmeler iPhone'da (iOS 17) denendi ve çalışıyor.
CarPlay'de denenmedi. Köprü yalnızca Windows'ta çalıştırıldı. Orca ya da Stably ile bağlantısı
yoktur.

### Gerekenler
- Windows, Orca, Node 24
- Tailscale: bilgisayar ve iPhone aynı hesapta
- Giriş yapılmış Claude CLI (cevapları özetlemek için)

### 1. Bilgisayar
```
npm start
```
Ekranda telefona gireceğin iki değer çıkar: **Address** (adres) ve **Key** (anahtar).
Anahtar parola gibidir: paylaşma.

Bir kez, **yönetici** PowerShell'de (yalnızca Tailscale cihazlarına izin verir):
```
New-NetFirewallRule -DisplayName "Orca Siri bridge" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765 -RemoteAddress 100.64.0.0/10
```

Claude ya da Orca başka bir yerde kuruluysa `CLAUDE_BIN` ve `ORCA_BIN` ortam değişkenlerine `.exe`
yolunu ver.

### 2. iPhone
Kestirmeler uygulamasında yeni bir kestirme oluştur, adını **Orca Asistan** koy ve şöyle kur:

<img src="docs/images/shortcut-tr.png" width="900" alt="Orca Asistan kestirmesi, işlem işlem. Aynı adımlar aşağıda yazılı.">

```
URL: <Adres>
Metin: <Anahtar>
Yinele 10 kez
   Giriş İste (Metin): Ne yapayım?
   URL'nin İçeriğini Al: URL/sor
       Yöntem: POST
       Başlık: Authorization = Bearer <yukarıdaki Metin>
       Gövde (JSON): metin = Sağlanan Giriş
   Sözlük Değerini Al: URL'nin İçeriği → soyle
   Metni Seslendir: Sözlük Değeri     (Bitene Kadar Bekle açık, Dil Türkçe)
   Sözlük Değerini Al: URL'nin İçeriği → bitti
   Eğer Sözlük Değeri herhangi bir değeri var
      Bu Kestirmeyi Durdur
   Eğer'i Bitir
Yinelemeyi Bitir
```
`metin`, `soyle` ve `bitti` küçük harfle yazılır.

Kopyanı paylaşacaksan önce adres ve anahtar yerine `http://100.x.y.z:8765` ve `ANAHTAR` yaz,
sonra görselde **C** ile gösterilen iki soruyu ekle. `Authorization` satırında anahtarının
kendisinin değil, Metin değişkeninin durduğunu kontrol et.

### 3. Kullanım
"Hey Siri, Orca Asistan" de, sonra konuş.

| Söylediğin | Olan |
|---|---|
| bir istek | sohbete gönderilir; 15 saniyede biterse özeti okunur |
| "durum" | oturumun durumu okunur, mesaj gönderilmez |
| "bitir", "sohbeti bitirelim", "yeter" | kestirme durur |

**Hangi sohbet?** Projenin adını söyle: "Market projesinde testleri çalıştır". Uzun adların ilk
sözcükleri yeter (`team-up-phase-2x90` için "team up"); çalışma alanı adı ya da sohbet başlığı da
olur. Ad söylemezsen en son **mesaj gönderdiğin** sohbet, henüz göndermediysen en son güncellenen.
Köprü yeniden başlayınca ilk cümlede adı söyle. Cümlen açık sohbeti olmayan bir projeyle
başlıyorsa mesaj gönderilmez, açık projeler okunur. Cevap, mesajın gittiği sohbetin adıyla başlar.

**Hangi ajanlar?** Orca'nın sohbet olarak gösterdiği her ajan (Claude, Codex ve diğerleri), hangi
model ayarlı olursa olsun. Yalnızca Claude ile denendi. Terminal oturumları desteklenmez.

### Bilinmesi gerekenler
- Siri kilitli telefonda da kestirme çalıştırabilir: telefona yakın olan biri ajana iş verebilir.
- Gönderdiğin mesajla ajan, oturumun izinleri kadar iş yapabilir. Köprü hiçbir izni onaylamaz.
- Özet için cevabın son 6000 karakteri `claude -p` ile Anthropic'e gider ve kotandan harcar.
  Özet alınamazsa cevabın ilk iki cümlesi okunur.
- Bağlantı HTTP'dir; şifrelemeyi Tailscale sağlar.
- Bilgisayar uyanık, Orca ve köprü açık olmalı. Yalnızca o bilgisayardaki sohbetler desteklenir.

API tablosu ve testler için [İngilizce bölüme](#api) bak.
