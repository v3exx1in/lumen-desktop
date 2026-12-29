param([string]$OutFile = "")
# Every installed program: Start Menu shortcuts, the Windows app list (Store apps, Steam games), then the
# "installed programs" registry for what has no shortcut at all. Outputs JSON.
$ErrorActionPreference = "SilentlyContinue"
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
$items = New-Object System.Collections.ArrayList
$names = @{}; $targets = @{}
# uninstallers, manuals and links are not programs ("Revo Uninstaller" is)
$skipName = '(?i)(^\W*(uninstall|удалить|деинсталлировать|Äåèíñòàëëèðîâàòü)\b|\buninstall$|readme|прочти|^справка|\bhelp$|website|on the web$|\bсайт|documentation|документац|\bmanuals?\b|release notes|лиценз|^license|\beula\b|changelog|install notes|^новости в|руководство|support center$|^support$|^visit |^samples?\b|module docs)'
$skipFile = '(?i)(\.(chm|txt|pdf|html?|rtf|url|ini|md|docx?)$|\\(unins\d*|uninstall|uninst)[^\\]*\.exe$|^https?:)'
function Norm([string]$s) { return ($s.ToLowerInvariant() -replace '[^\p{L}\p{Nd}]', '') }
function AddItem($o) {
  $key = Norm $o.name
  if (-not $key) { $key = $o.name.ToLowerInvariant() }
  if ($names.ContainsKey($key)) { return }
  $names[$key] = $true
  if ($o.target) { $targets[$o.target.ToLowerInvariant()] = $true }
  [void]$items.Add($o)
}

# 1. shortcuts
$shell = New-Object -ComObject WScript.Shell
foreach ($root in @((Join-Path $env:ProgramData "Microsoft\Windows\Start Menu\Programs"), (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"))) {
  Get-ChildItem -Path $root -Recurse -Filter *.lnk | ForEach-Object {
    $name = $_.BaseName -replace '\s*-\s*(Shortcut|Ярлык)$', ''
    if ($name -match $skipName) { return }
    $sc = $shell.CreateShortcut($_.FullName)
    if ([string]$sc.TargetPath -match $skipFile) { return }
    AddItem @{ id = 'app:' + $_.FullName; name = $name; lnk = $_.FullName; target = [string]$sc.TargetPath }
  }
}

$keys = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
$installed = @(Get-ItemProperty $keys)
$steamIcons = @{}
foreach ($p in $installed) { if ($p.PSChildName -match '^Steam App (\d+)$') { $n = $matches[1]; $i = ([string]$p.DisplayIcon).Trim('"'); if ($i -and (Test-Path -LiteralPath $i)) { $steamIcons[$n] = $i } } }

# 2. the same list the Windows Start menu shows
$known = @{ '{6D809377-6AF0-444B-8957-A3773F02200E}' = $env:ProgramW6432; '{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}' = ${env:ProgramFiles(x86)}; '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}' = "$env:SystemRoot\System32"; '{D65231B0-B2F1-4857-A4CE-A8E7C6EA7D27}' = "$env:SystemRoot\SysWOW64"; '{F38BF404-1D43-42F2-9305-67DE0B28FC23}' = $env:SystemRoot }
foreach ($a in Get-StartApps) {
  $id = [string]$a.AppID; $name = ([string]$a.Name) -replace '\s*-\s*(Shortcut|Ярлык)$', ''
  if ($name -match $skipName -or $id -match $skipFile) { continue }
  $target = $id
  if ($id -match '^(\{[0-9A-Fa-f-]+\})(.*)$' -and $known[$matches[1]]) { $target = $known[$matches[1]] + $matches[2] }
  if ($target -notmatch '^[A-Za-z]:\\.*\.exe$') { $target = '' }
  $ico = ''; if ($id -match '^steam://rungameid/(\d+)$') { $ico = [string]$steamIcons[$matches[1]] }
  AddItem @{ id = 'sys:' + $id; name = $name; appid = $id; target = $target; icon = $ico }
}

# 3. installed, but without a shortcut
$noise = '(?i)(redistributable|runtime|\bdrivers?\b|\bsdk\b|webview|\.net\b|physx|update helper|maintenance service|bonjour|application support|device support|\badd-?in\b|components?$|\bcodec\b|openal|web deploy|language pack|hotfix|database$|edgewebview|anti-?cheat|\bservices?$)'
$badExe = '(?i)(unins|setup|install|crash|report|update|redist|helper|handler|dxweb|dotnet|vc_?redist)'
foreach ($p in $installed) {
  $name = ([string]$p.DisplayName).Trim()
  if (-not $name -or $p.SystemComponent -eq 1 -or $p.ParentKeyName -or $name -match $noise -or $name -match $skipName) { continue }
  $icon = (([string]$p.DisplayIcon) -replace ',\s*-?\d+\s*$', '').Trim().Trim('"') -replace '/', '\'
  $dir = ([string]$p.InstallLocation).Trim().Trim('"').TrimEnd('\') -replace '/', '\'
  $clean = ($name -replace '(?i)\s*\(?(x64|x86|64-bit|32-bit|64bit)[^)]*\)?', '' -replace '(?i)\s+(version\s+)?v?\d+(\.\d+)+.*$', '').Trim()
  if (-not $clean) { $clean = $name }
  if ($p.PSChildName -match '^Steam App (\d+)$') { AddItem @{ id = 'uri:steam://rungameid/' + $matches[1]; name = $name; uri = 'steam://rungameid/' + $matches[1]; icon = $icon }; continue }
  $exe = ''
  if ($icon -match '\.exe$' -and (Split-Path $icon -Leaf) -notmatch $badExe -and $icon -notmatch '(?i)(\\(Package Cache|Installer)\\|~\d)' -and (Test-Path -LiteralPath $icon)) { $exe = $icon }
  elseif ($dir -match '^[A-Za-z]:\\.+' -and (Test-Path -LiteralPath $dir)) {
    $want = Norm $clean
    $all = @(Get-ChildItem -LiteralPath $dir -Filter *.exe -File | Where-Object { $_.Name -notmatch $badExe })
    $hit = @($all | Where-Object { $n = Norm $_.BaseName; $n -and ($n -eq $want -or ($n.Length -ge 3 -and $want.Contains($n)) -or $n.Contains($want)) })
    if (-not $hit) { $hit = @($all | Where-Object { Test-Path -LiteralPath (Join-Path $dir ($_.BaseName + '_Data')) }) } # Unity games
    if (-not $hit -and $all.Count -eq 1) { $hit = $all }
    if ($hit) { $exe = $hit[0].FullName }
  }
  if (-not $exe -or $targets.ContainsKey($exe.ToLowerInvariant())) { continue }
  AddItem @{ id = 'exe:' + $exe; name = $clean; exe = $exe; target = $exe }
}

$json = ConvertTo-Json -InputObject @($items | Sort-Object { $_.name }) -Compress -Depth 4
if ($OutFile) { [System.IO.File]::WriteAllText($OutFile, $json, (New-Object System.Text.UTF8Encoding($false))) }
else { [Console]::Out.WriteLine($json) }
