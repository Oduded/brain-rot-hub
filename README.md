<p align="center">
  <img src="assets/icon.png" width="96" alt="">
</p>

<h1 align="center">Brain Rot Hub</h1>

<p align="center">
  Satu jendela untuk hiburan di monitor kedua: YouTube, WhatsApp, Telegram, X, dan situs apa pun,<br>
  plus kontrol Spotify dan pengatur jalur audio per aplikasi, tanpa membuka Sound Settings Windows.
</p>

<p align="center"><i>English summary at the bottom.</i></p>

---

## Fitur

- **2 atau 3 panel bertumpuk**, dirancang untuk monitor yang diputar potret. Ukuran tiap panel bisa ditarik.
- **Situs bawaan:** YouTube, WhatsApp Web, Telegram Web, X. **Tambah situs sendiri** (Twitch, Discord, Reddit, dll.) lewat tombol 🌐 atau **+**.
- **Kontrol musik:** judul, artis, gambar album, play/pause/next/prev, dan lompat posisi lagu untuk Spotify desktop atau sumber media apa pun di Windows. Tidak perlu Spotify Premium.
- **Jalur audio per aplikasi** (tombol 🔊): pilih Spotify keluar dari headset, game dari speaker, dan seterusnya.
- **Jalur audio per panel** (ikon 🎧 di tiap panel): misalnya YouTube ke speaker, WhatsApp ke monitor.
- Login tiap situs tersimpan. Otomatis terbuka di monitor potret kalau ada.

## Persyaratan

- Windows 10 atau 11
- [Node.js](https://nodejs.org) 18 ke atas

## Cara pasang

```powershell
git clone https://github.com/Oduded/brain-rot-hub.git
cd brain-rot-hub
npm install
npm run install-app
```

`install-app` menyalin aplikasi ke `%LOCALAPPDATA%\Programs\Brain Rot Hub`, membuat shortcut di Desktop dan Start Menu, lalu menjalankannya. Untuk pin ke taskbar: klik kanan ikonnya di taskbar, lalu pilih **Pin to taskbar**.

Untuk mencoba tanpa memasang: `npm start`.

## Cara memodifikasi

| Mau mengubah… | Lihat |
|---|---|
| Situs bawaan, warna, susunan panel awal | `BUILTIN` dan `DEFAULT_LAYOUT` di [`renderer/renderer.js`](renderer/renderer.js) |
| Tampilan dan warna | [`renderer/styles.css`](renderer/styles.css) |
| Jendela, monitor yang dipilih, izin | [`main.js`](main.js) |
| Audio Windows dan kontrol media | [`helper/helper.ps1`](helper/helper.ps1) |

Setelah mengubah kode, jalankan `npm run install-app` lagi untuk memperbarui aplikasi yang terpasang.

## Cara kerjanya

- **Electron** menampilkan tiap situs di dalam `<webview>`, dengan sesi bersama supaya login tersimpan.
- **`helper/helper.ps1`** adalah proses PowerShell kecil yang berjalan di latar belakang dan berkomunikasi lewat JSON per baris:
  - **Kontrol media** memakai Windows Media Session (`GlobalSystemMediaTransportControlsSessionManager`), API yang sama dengan panel media di Windows.
  - **Jalur audio per aplikasi** memakai antarmuka internal Windows `AudioPolicyConfig`, yang sama dengan pengaturan *App volume and device preferences* dan dipakai juga oleh [EarTrumpet](https://github.com/File-New-Project/EarTrumpet). Antarmuka ini tidak didokumentasikan resmi oleh Microsoft, jadi bisa berubah di versi Windows mendatang.
- **Audio per panel** memakai `HTMLMediaElement.setSinkId()` di dalam halaman.

## Keterbatasan

- Situs dengan DRM (Netflix, Spotify Web, Disney+) tidak bisa diputar di panel, karena Electron standar tidak menyertakan Widevine.
- Login Google kadang menolak browser tersemat. YouTube tetap bisa ditonton tanpa login.
- Aplikasi desktop (bukan situs web) tidak bisa dimasukkan ke dalam panel.

## Lisensi

[MIT](LICENSE): bebas dipakai, dimodifikasi, dan dibagikan ulang.

---

## English summary

**Brain Rot Hub** is a Windows desktop app (Electron) for a portrait second monitor. It stacks 2–3 web panels (YouTube, WhatsApp Web, Telegram Web, X, or any site you add), shows a now-playing bar that controls Spotify or any Windows media source, and lets you route audio per app or per panel to a different output device without opening Windows Sound Settings.

```powershell
npm install
npm run install-app   # installs to %LOCALAPPDATA%\Programs and creates shortcuts
```

Per-app audio routing relies on the undocumented Windows `AudioPolicyConfig` interface (the same one EarTrumpet uses). MIT licensed.
