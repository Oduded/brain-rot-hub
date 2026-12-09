# Pasang / perbarui Brain Rot Hub ke %LOCALAPPDATA%\Programs\Brain Rot Hub,
# buat shortcut di Desktop dan Start Menu, lalu pin ke taskbar.
param([switch]$NoPin, [switch]$NoLaunch)
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$name = 'Brain Rot Hub'
$dest = Join-Path $env:LOCALAPPDATA "Programs\$name"
$exe = Join-Path $dest "$name.exe"

# 1. Tutup aplikasi yang sedang jalan.
Get-Process -Name $name -ErrorAction SilentlyContinue | Stop-Process -Force
Get-Process -Name electron -ErrorAction SilentlyContinue |
  Where-Object { $_.Path -and $_.Path.StartsWith($src, [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force
Start-Sleep -Milliseconds 800

# 2. Salin runtime Electron (sekali / saat versi berubah) dan kode aplikasi.
$dist = Join-Path $src 'node_modules\electron\dist'
if (-not (Test-Path $dist)) { throw "Electron belum terpasang. Jalankan 'npm install' di $src dulu." }
New-Item -ItemType Directory -Force $dest | Out-Null
robocopy $dist $dest /E /NFL /NDL /NJH /NJS /NP /XF electron.exe default_app.asar | Out-Null
Copy-Item (Join-Path $dist 'electron.exe') $exe -Force
Remove-Item (Join-Path $dest 'resources\default_app.asar') -ErrorAction SilentlyContinue

$appDir = Join-Path $dest 'resources\app'
if (Test-Path $appDir) { Remove-Item $appDir -Recurse -Force }
New-Item -ItemType Directory -Force $appDir | Out-Null
foreach ($item in 'main.js', 'preload.js', 'package.json', 'renderer', 'helper', 'assets') {
  Copy-Item (Join-Path $src $item) $appDir -Recurse -Force
}
Write-Host "Terpasang di $dest"

# 3. Shortcut Desktop + Start Menu (dengan AppUserModelID agar menyatu dengan jendela di taskbar).
$desktop = [Environment]::GetFolderPath('Desktop')
$startMenu = [Environment]::GetFolderPath('Programs').TrimEnd('\')
$p = Start-Process $exe -ArgumentList '--make-shortcuts', "`"$desktop`"", "`"$startMenu`"" -PassThru
if (-not $p.WaitForExit(30000)) { $p.Kill(); throw 'Pembuatan shortcut macet.' }
$lnk = Join-Path $startMenu "$name.lnk"
if (-not (Test-Path (Join-Path $desktop "$name.lnk"))) { throw 'Shortcut desktop gagal dibuat.' }
Write-Host 'Shortcut dibuat di Desktop dan Start Menu'

# 4. Pin ke taskbar (Windows 10 menyembunyikan perintah ini; dipinjam sementara lewat registry pengguna).
if (-not $NoPin) {
  $pinned = Join-Path $env:APPDATA "Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\$name.lnk"
  if (Test-Path $pinned) {
    Write-Host 'Sudah ter-pin di taskbar'
  } else {
    $key = 'HKCU:\Software\Classes\*\shell\pintotaskbar'
    try {
      $handler = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\CommandStore\shell\Windows.taskbarpin').ExplorerCommandHandler
      New-Item $key -Force | Out-Null
      Set-ItemProperty $key -Name ExplorerCommandHandler -Value $handler
      $shellApp = New-Object -ComObject Shell.Application
      $folder = $shellApp.Namespace((Split-Path $lnk))
      $folder.ParseName((Split-Path $lnk -Leaf)).InvokeVerb('pintotaskbar')
      Start-Sleep -Seconds 1
    } finally {
      Remove-Item 'HKCU:\Software\Classes\*\shell\pintotaskbar' -Recurse -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path $pinned) { Write-Host 'Ter-pin di taskbar' }
    else { Write-Host 'Pin otomatis gagal: klik kanan shortcut di Desktop > Pin to taskbar' }
  }
}

if (-not $NoLaunch) { Start-Process $exe }
