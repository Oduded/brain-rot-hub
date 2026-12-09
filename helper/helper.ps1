# Hub helper: audio routing per aplikasi + kontrol media Windows.
# Protokol: satu baris JSON per perintah di stdin -> satu baris JSON di stdout.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$cs = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace HubAudio {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCo {}

  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
    [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
    [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
  }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection {
    [PreserveSig] int GetCount(out int count);
    [PreserveSig] int Item(int index, out IMMDevice device);
  }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    [PreserveSig] int OpenPropertyStore(int access, out IntPtr store);
    [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int GetState(out int state);
  }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    [PreserveSig] int GetAudioSessionControl(IntPtr guid, int flags, out IntPtr ctl);
    [PreserveSig] int GetSimpleAudioVolume(IntPtr guid, int flags, out IntPtr vol);
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e);
  }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator {
    [PreserveSig] int GetCount(out int count);
    [PreserveSig] int GetSession(int index, out IAudioSessionControl2 session);
  }
  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    [PreserveSig] int GetState(out int state);
    [PreserveSig] int GetDisplayName(out IntPtr name);
    [PreserveSig] int SetDisplayName(IntPtr a, IntPtr b);
    [PreserveSig] int GetIconPath(out IntPtr path);
    [PreserveSig] int SetIconPath(IntPtr a, IntPtr b);
    [PreserveSig] int GetGroupingParam(out Guid g);
    [PreserveSig] int SetGroupingParam(IntPtr a, IntPtr b);
    [PreserveSig] int RegisterAudioSessionNotification(IntPtr a);
    [PreserveSig] int UnregisterAudioSessionNotification(IntPtr a);
    [PreserveSig] int GetSessionIdentifier(out IntPtr s);
    [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr s);
    [PreserveSig] int GetProcessId(out uint pid);
    [PreserveSig] int IsSystemSoundsSession();
    [PreserveSig] int SetDuckingPreference(bool optOut);
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float level, ref Guid ctx);
    [PreserveSig] int GetMasterVolume(out float level);
    [PreserveSig] int SetMute(int mute, ref Guid ctx);
    [PreserveSig] int GetMute(out int mute);
  }

  // Antarmuka internal Windows untuk "App volume and device preferences" (dipakai juga oleh EarTrumpet).
  [ComImport, Guid("ab3d4648-e242-459f-b02f-541c70306324"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
  interface IPolicyNew {
    int p1(); int p2(); int p3(); int p4(); int p5(); int p6(); int p7(); int p8(); int p9(); int p10();
    int p11(); int p12(); int p13(); int p14(); int p15(); int p16(); int p17(); int p18(); int p19();
    [PreserveSig] int SetPersistedDefaultAudioEndpoint(uint pid, int flow, int role, IntPtr deviceId);
    [PreserveSig] int GetPersistedDefaultAudioEndpoint(uint pid, int flow, int role, [Out, MarshalAs(UnmanagedType.HString)] out string deviceId);
    [PreserveSig] int ClearAllPersistedApplicationDefaultEndpoints();
  }
  [ComImport, Guid("2a59116d-6c4f-45e0-a74f-707e3fef9258"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
  interface IPolicyOld {
    int p1(); int p2(); int p3(); int p4(); int p5(); int p6(); int p7(); int p8(); int p9(); int p10();
    int p11(); int p12(); int p13(); int p14(); int p15(); int p16(); int p17(); int p18(); int p19();
    [PreserveSig] int SetPersistedDefaultAudioEndpoint(uint pid, int flow, int role, IntPtr deviceId);
    [PreserveSig] int GetPersistedDefaultAudioEndpoint(uint pid, int flow, int role, [Out, MarshalAs(UnmanagedType.HString)] out string deviceId);
    [PreserveSig] int ClearAllPersistedApplicationDefaultEndpoints();
  }

  public class AppSession {
    public string Name; public uint[] Pids; public double Volume; public bool Muted;
    public bool Active; public string DeviceId;
  }

  public static class Audio {
    [DllImport("combase.dll", PreserveSig = false)]
    static extern void RoGetActivationFactory([MarshalAs(UnmanagedType.HString)] string cls, [In] ref Guid iid, [Out, MarshalAs(UnmanagedType.IInspectable)] out object factory);
    [DllImport("combase.dll", PreserveSig = false)]
    static extern void WindowsCreateString([MarshalAs(UnmanagedType.LPWStr)] string src, int len, out IntPtr hstr);
    [DllImport("combase.dll", PreserveSig = false)]
    static extern void WindowsDeleteString(IntPtr hstr);

    const string Prefix = @"\\?\SWD#MMDEVAPI#";
    const string Suffix = "#{e6327cad-dcec-4949-ae8a-991e976a79d2}";
    static object policy;

    static object Policy() {
      if (policy != null) return policy;
      const string cls = "Windows.Media.Internal.AudioPolicyConfig";
      try { Guid g = typeof(IPolicyNew).GUID; RoGetActivationFactory(cls, ref g, out policy); policy = (IPolicyNew)policy; }
      catch { Guid g = typeof(IPolicyOld).GUID; RoGetActivationFactory(cls, ref g, out policy); policy = (IPolicyOld)policy; }
      return policy;
    }

    static IMMDeviceEnumerator Enumerator() { return (IMMDeviceEnumerator)(new MMDeviceEnumeratorCo()); }

    public static string[] ActiveRenderIds() {
      var list = new List<string>();
      IMMDeviceCollection col; Enumerator().EnumAudioEndpoints(0, 1, out col);
      int n; col.GetCount(out n);
      for (int i = 0; i < n; i++) { IMMDevice d; col.Item(i, out d); string id; d.GetId(out id); list.Add(id); }
      return list.ToArray();
    }

    public static string DefaultRenderId() {
      IMMDevice d; if (Enumerator().GetDefaultAudioEndpoint(0, 1, out d) != 0 || d == null) return "";
      string id; d.GetId(out id); return id;
    }

    static string GetPersisted(uint pid) {
      object p = Policy(); string s = null;
      if (p is IPolicyNew) ((IPolicyNew)p).GetPersistedDefaultAudioEndpoint(pid, 0, 1, out s);
      else ((IPolicyOld)p).GetPersistedDefaultAudioEndpoint(pid, 0, 1, out s);
      if (string.IsNullOrEmpty(s)) return "";
      if (s.StartsWith(Prefix)) s = s.Substring(Prefix.Length);
      int k = s.IndexOf("#{"); if (k >= 0) s = s.Substring(0, k);
      return s;
    }

    static void SetPersisted(uint pid, string deviceId) {
      object p = Policy();
      IntPtr h = IntPtr.Zero;
      if (!string.IsNullOrEmpty(deviceId)) { string full = Prefix + deviceId + Suffix; WindowsCreateString(full, full.Length, out h); }
      try {
        foreach (int role in new[] { 0, 1 }) {
          int hr = (p is IPolicyNew) ? ((IPolicyNew)p).SetPersistedDefaultAudioEndpoint(pid, 0, role, h)
                                     : ((IPolicyOld)p).SetPersistedDefaultAudioEndpoint(pid, 0, role, h);
          if (hr != 0) Marshal.ThrowExceptionForHR(hr);
        }
      } finally { if (h != IntPtr.Zero) WindowsDeleteString(h); }
    }

    static string ProcName(uint pid) {
      try { return Process.GetProcessById((int)pid).ProcessName; } catch { return null; }
    }

    static IEnumerable<KeyValuePair<string, IAudioSessionControl2>> AllSessions() {
      var en = Enumerator();
      foreach (var id in ActiveRenderIds()) {
        IMMDevice d; if (en.GetDevice(id, out d) != 0) continue;
        Guid iid = typeof(IAudioSessionManager2).GUID; object o;
        if (d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) continue;
        IAudioSessionEnumerator se; ((IAudioSessionManager2)o).GetSessionEnumerator(out se);
        int n; se.GetCount(out n);
        for (int i = 0; i < n; i++) {
          IAudioSessionControl2 s; se.GetSession(i, out s);
          yield return new KeyValuePair<string, IAudioSessionControl2>(id, s);
        }
      }
    }

    public static AppSession[] Sessions() {
      var map = new Dictionary<string, AppSession>(StringComparer.OrdinalIgnoreCase);
      var pids = new Dictionary<string, HashSet<uint>>(StringComparer.OrdinalIgnoreCase);
      foreach (var kv in AllSessions()) {
        var s = kv.Value; int state; s.GetState(out state);
        if (state == 2) continue;
        uint pid; s.GetProcessId(out pid);
        if (pid == 0 || s.IsSystemSoundsSession() == 0) continue;
        string name = ProcName(pid); if (name == null) continue;
        AppSession a;
        if (!map.TryGetValue(name, out a)) {
          a = new AppSession { Name = name, Volume = 1, DeviceId = "" };
          map[name] = a; pids[name] = new HashSet<uint>();
          var v = (ISimpleAudioVolume)s; float lv; int m; v.GetMasterVolume(out lv); v.GetMute(out m);
          a.Volume = lv; a.Muted = m != 0;
        }
        pids[name].Add(pid);
        if (state == 1) a.Active = true;
      }
      foreach (var a in map.Values) {
        a.Pids = new List<uint>(pids[a.Name]).ToArray();
        try { a.DeviceId = GetPersisted(a.Pids[0]); } catch { a.DeviceId = ""; }
      }
      return new List<AppSession>(map.Values).ToArray();
    }

    static uint[] PidsOf(string name) {
      var l = new List<uint>();
      foreach (var p in Process.GetProcessesByName(name)) l.Add((uint)p.Id);
      return l.ToArray();
    }

    public static string DeviceOf(string name) {
      foreach (var pid in PidsOf(name)) { try { return GetPersisted(pid); } catch { } }
      return "";
    }

    public static int SetDevice(string name, string deviceId) {
      int c = 0;
      foreach (var pid in PidsOf(name)) { try { SetPersisted(pid, deviceId); c++; } catch { } }
      return c;
    }

    public static void SetVolume(string name, double level, int mute) {
      Guid ctx = Guid.Empty;
      foreach (var kv in AllSessions()) {
        uint pid; kv.Value.GetProcessId(out pid);
        if (pid == 0 || !string.Equals(ProcName(pid), name, StringComparison.OrdinalIgnoreCase)) continue;
        var v = (ISimpleAudioVolume)kv.Value;
        if (level >= 0) v.SetMasterVolume((float)Math.Max(0, Math.Min(1, level)), ref ctx);
        if (mute >= 0) v.SetMute(mute, ref ctx);
      }
    }
  }
}
'@
Add-Type -TypeDefinition $cs -Language CSharp

# ---------- Kontrol media (Windows Media Session / SMTC) ----------
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await-Op($op, [Type]$type) {
  $t = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
  $null = $t.Wait(5000)
  $t.Result
}
$script:mgr = Await-Op ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$script:artCache = @{}
$script:asStreamForRead = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream]))

function Get-Art($props, $key) {
  if ($script:artCache.ContainsKey($key)) { return $script:artCache[$key] }
  $data = $null
  try {
    if ($props.Thumbnail) {
      $ras = Await-Op ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
      $stream = $script:asStreamForRead.Invoke($null, @($ras))
      $ms = New-Object System.IO.MemoryStream
      $stream.CopyTo($ms)
      $data = 'data:image/png;base64,' + [Convert]::ToBase64String($ms.ToArray())
      $stream.Dispose(); $ms.Dispose()
    }
  } catch { $data = $null }
  if ($script:artCache.Count -gt 30) { $script:artCache.Clear() }
  $script:artCache[$key] = $data
  return $data
}

function Get-MediaSessions {
  $out = @()
  foreach ($s in $script:mgr.GetSessions()) {
    try {
      $p = Await-Op ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $info = $s.GetPlaybackInfo()
      $tl = $s.GetTimelineProperties()
      $key = "$($s.SourceAppUserModelId)|$($p.Title)|$($p.Artist)"
      $out += [pscustomobject]@{
        app      = $s.SourceAppUserModelId
        title    = $p.Title
        artist   = $p.Artist
        album    = $p.AlbumTitle
        status   = [string]$info.PlaybackStatus
        position = $tl.Position.TotalSeconds
        duration = $tl.EndTime.TotalSeconds
        updated  = $tl.LastUpdatedTime.ToUnixTimeMilliseconds()
        art      = (Get-Art $p $key)
      }
    } catch { }
  }
  return , $out
}

function Find-MediaSession($app) {
  foreach ($s in $script:mgr.GetSessions()) { if ($s.SourceAppUserModelId -eq $app) { return $s } }
  return $script:mgr.GetCurrentSession()
}

function Get-DeviceNames {
  $names = @{}
  $root = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\Render'
  foreach ($k in Get-ChildItem $root -ErrorAction SilentlyContinue) {
    try {
      $pp = Get-ItemProperty -Path (Join-Path $k.PSPath 'Properties')
      $desc = $pp.'{a45c254e-df1c-4efd-8020-67d146a850e0},2'
      $iface = $pp.'{b3f8fa53-0004-438e-9003-51a46e139bfc},6'
      $names[$k.PSChildName.ToLower()] = if ($iface) { "$desc ($iface)" } else { $desc }
    } catch { }
  }
  return $names
}

function Invoke-Cmd($req) {
  switch ($req.cmd) {
    'devices' {
      $names = Get-DeviceNames
      $def = [HubAudio.Audio]::DefaultRenderId()
      $list = @()
      foreach ($id in [HubAudio.Audio]::ActiveRenderIds()) {
        $guid = ($id -split '\.')[-1].ToLower()
        $n = $names[$guid]; if (-not $n) { $n = $id }
        $list += [pscustomobject]@{ id = $id; name = $n; isDefault = ($id -eq $def) }
      }
      return , $list
    }
    'sessions' {
      $list = @()
      foreach ($a in [HubAudio.Audio]::Sessions()) {
        $list += [pscustomobject]@{ name = $a.Name; volume = $a.Volume; muted = $a.Muted; active = $a.Active; deviceId = $a.DeviceId }
      }
      # Aplikasi favorit tetap tampil walau belum mengeluarkan suara.
      foreach ($fav in @('Spotify')) {
        if (($list | Where-Object { $_.name -eq $fav }).Count -eq 0 -and (Get-Process $fav -ErrorAction SilentlyContinue)) {
          $list += [pscustomobject]@{ name = $fav; volume = $null; muted = $false; active = $false; deviceId = [HubAudio.Audio]::DeviceOf($fav) }
        }
      }
      return , $list
    }
    'setDevice' { return [HubAudio.Audio]::SetDevice($req.app, [string]$req.deviceId) }
    'setVolume' { [HubAudio.Audio]::SetVolume($req.app, [double]$req.volume, -1); return $true }
    'setMute'   { [HubAudio.Audio]::SetVolume($req.app, -1, [int][bool]$req.muted); return $true }
    'media'     { return Get-MediaSessions }
    'mediaCtl'  {
      $s = Find-MediaSession $req.app
      if (-not $s) { return $false }
      switch ($req.action) {
        'toggle' { return Await-Op ($s.TryTogglePlayPauseAsync()) ([bool]) }
        'next'   { return Await-Op ($s.TrySkipNextAsync()) ([bool]) }
        'prev'   { return Await-Op ($s.TrySkipPreviousAsync()) ([bool]) }
        'seek'   { return Await-Op ($s.TryChangePlaybackPositionAsync([long]([double]$req.seconds * 10000000))) ([bool]) }
      }
    }
    default { throw "Perintah tidak dikenal: $($req.cmd)" }
  }
}

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if (-not $line.Trim()) { continue }
  $id = $null
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $data = Invoke-Cmd $req
    $resp = @{ id = $id; ok = $true; data = $data }
  } catch {
    $resp = @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
  [Console]::Out.WriteLine(($resp | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
}
