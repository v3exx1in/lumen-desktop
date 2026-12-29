param(
  [string]$ArtDir = "",
  [int]$PollMs = 300
)
# Lumen media bridge: polls the Windows System Media Transport Controls (SMTC)
# and accepts play/pause/next/previous/seek commands from stdin.
$ErrorActionPreference = "Stop"
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
if (-not $ArtDir) { $ArtDir = Join-Path $env:TEMP "lumen-media-art" }
try { New-Item -ItemType Directory -Force -Path $ArtDir | Out-Null } catch {}

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSession, Windows.Media.Control, ContentType=WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackInfo, Windows.Media.Control, ContentType=WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionTimelineProperties, Windows.Media.Control, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType=WindowsRuntime]

function Emit($obj) {
  try {
    $json = $obj | ConvertTo-Json -Compress -Depth 5
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()
  } catch {}
}

function Get-Manager {
  try {
    return Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  } catch { return $null }
}

function Find-Session($mgr) {
  if ($null -eq $mgr) { return $null }
  $cur = $null
  try { $cur = $mgr.GetCurrentSession() } catch {}
  if ($null -ne $cur) { return $cur }
  try {
    $sessions = $mgr.GetSessions()
    foreach ($s in $sessions) {
      try {
        if ($s.GetPlaybackInfo().PlaybackStatus -eq [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionPlaybackStatus]::Playing) { return $s }
      } catch {}
    }
    if ($sessions.Count -gt 0) { return $sessions[0] }
  } catch {}
  return $null
}

function Save-Art($thumb, $sig) {
  try {
    if ($null -eq $thumb) { return "" }
    $md5 = [System.Security.Cryptography.MD5]::Create()
    $hash = -join ($md5.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($sig)) | ForEach-Object { $_.ToString("x2") })
    $path = Join-Path $ArtDir ("cover-" + $hash + ".img")
    if (-not (Test-Path $path)) {
      $ras = Await ($thumb.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
      $iis = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
      $m = [System.IO.WindowsRuntimeStreamExtensions].GetMethod("AsStreamForRead", [type[]]@($iis))
      $net = $m.Invoke($null, @($ras))
      $fs = [System.IO.File]::Create($path)
      try { $net.CopyTo($fs) } finally { $fs.Close(); try { $net.Close() } catch {} }
    }
    $ext = ".img"
    if (Test-Path $path) {
      $bytes = [System.IO.File]::ReadAllBytes($path)
      if ($bytes.Length -ge 8) {
        if ($bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50) { $ext = ".png" }
        elseif ($bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8) { $ext = ".jpg" }
        elseif ($bytes[0] -eq 0x52 -and $bytes[1] -eq 0x49 -and $bytes[8] -eq 0x57) { $ext = ".webp" }
        elseif ($bytes[0] -eq 0x47 -and $bytes[1] -eq 0x49) { $ext = ".gif" }
        elseif ($bytes[0] -eq 0x42 -and $bytes[1] -eq 0x4D) { $ext = ".bmp" }
      }
      $final = Join-Path $ArtDir ("cover-" + $hash + $ext)
      if ($final -ne $path) { try { Move-Item -Force $path $final } catch {} }
      return $final
    }
  } catch {}
  return ""
}

$mgr = Get-Manager
$session = $null
$sig = ""
$artPath = ""
$lastStatus = ""
$lastEmit = [DateTime]::MinValue
$lastPropsPoll = [DateTime]::MinValue
$lastTimeline = $null
$hasEmitted = $false
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), [Console]::InputEncoding, $false, 4096, $true)
$readTask = $reader.ReadLineAsync()

while ($true) {
  $now = [DateTime]::UtcNow
  # ----- stdin commands -----
  if ($readTask.IsCompleted) {
    $line = $null
    try { $line = $readTask.Result } catch { $line = $null }
    if ($null -eq $line) { break }
    $line = $line.Trim()
    if ($line.Length -gt 0 -and $null -ne $session) {
      try {
        if ($line -eq "playpause") { $null = Await ($session.TryTogglePlayPauseAsync()) ([bool]) }
        elseif ($line -eq "next") { $null = Await ($session.TrySkipNextAsync()) ([bool]) }
        elseif ($line -eq "previous") { $null = Await ($session.TrySkipPreviousAsync()) ([bool]) }
        elseif ($line -eq "refresh") { $lastPropsPoll = [DateTime]::MinValue }
        elseif ($line.StartsWith("seek:")) {
          $ms = 0L
          [void][long]::TryParse($line.Substring(5), [ref]$ms)
          $ticks = $ms * 10000L
          $ok = Await ($session.TryChangePlaybackPositionAsync($ticks)) ([bool])
        }
      } catch {}
      $lastPropsPoll = [DateTime]::MinValue
      $lastEmit = [DateTime]::MinValue
    }
    $readTask = $reader.ReadLineAsync()
  }

  # ----- poll media session -----
  try {
    if ($null -eq $mgr) { $mgr = Get-Manager }
    if ($null -eq $session) { $session = Find-Session $mgr }
    if ($null -ne $session) {
      $timeline = $null
      $statusStr = "closed"
      $posMs = 0L; $durMs = 0L
      try {
        $info = $session.GetPlaybackInfo()
        $statusStr = $info.PlaybackStatus.ToString().ToLowerInvariant()
        $timeline = $session.GetTimelineProperties()
        $posMs = [long]$timeline.Position.TotalMilliseconds
        $durMs = [long]($timeline.EndTime.TotalMilliseconds - $timeline.StartTime.TotalMilliseconds)
        if ($durMs -lt 0) { $durMs = 0 }
      } catch {}

      $needProps = ($now - $lastPropsPoll).TotalMilliseconds -ge 700
      if ($needProps) {
        $lastPropsPoll = $now
        $props = $null
        try { $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]) } catch {}
        if ($null -eq $props -or [string]::IsNullOrWhiteSpace($props.Title)) {
          # session without metadata -> try another one
          $other = $null
          try {
            foreach ($s in $mgr.GetSessions()) {
              if ($s.SourceAppUserModelId -ne $session.SourceAppUserModelId) {
                try {
                  $p2 = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
                  if ($null -ne $p2 -and -not [string]::IsNullOrWhiteSpace($p2.Title)) { $other = $s; break }
                } catch {}
              }
            }
          } catch {}
          if ($null -ne $other) { $session = $other; $sig = ""; $lastPropsPoll = [DateTime]::MinValue }
          elseif ($statusStr -eq "closed" -or $null -eq $props) { $session = $null }
        } else {
          $title = [string]$props.Title
          $artist = [string]$props.Artist
          if ([string]::IsNullOrWhiteSpace($artist)) { $artist = [string]$props.AlbumArtist }
          $album = [string]$props.AlbumTitle
          $appId = ""
          try { $appId = [string]$session.SourceAppUserModelId } catch {}
          $newSig = $title + "|" + $artist + "|" + $album + "|" + $appId
          if ($newSig -ne $sig) {
            $sig = $newSig
            $artPath = ""
            try { $artPath = Save-Art $props.Thumbnail ($newSig + "|" + $now.Ticks) } catch {}
            if (-not $artPath) { try { $artPath = Save-Art $props.Thumbnail $newSig } catch {} }
          }
          $changed = ($statusStr -ne $lastStatus) -or (($now - $lastEmit).TotalMilliseconds -ge 900)
          if ($changed) {
            $lastStatus = $statusStr
            $lastEmit = $now
            $hasEmitted = $true
            Emit @{
              ok = $true; has = $true; title = $title; artist = $artist; album = $album;
              status = $statusStr; pos = $posMs; dur = $durMs; art = $artPath; app = $appId; ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
            }
          }
        }
      }
    }
    if ($null -eq $session) {
      if ($hasEmitted -or -not $script:noMediaEmitted) {
        $hasEmitted = $false
        $script:noMediaEmitted = $true
        Emit @{ ok = $true; has = $false; ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
        $sig = ""; $lastStatus = ""; $artPath = ""
      }
      if (($now - $lastPropsPoll).TotalMilliseconds -ge 1200) {
        $lastPropsPoll = $now
        $mgr = Get-Manager
        $session = Find-Session $mgr
      }
    }
  } catch {
    try { Emit @{ ok = $false; error = $_.Exception.Message } } catch {}
    $session = $null; $mgr = $null; $sig = ""
  }
  Start-Sleep -Milliseconds $PollMs
}
