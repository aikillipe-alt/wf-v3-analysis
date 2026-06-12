$ErrorActionPreference = "Stop"

$source = Split-Path -Parent $MyInvocation.MyCommand.Path
$targetRoot = Join-Path $env:APPDATA "Adobe\CEP\extensions"
$target = Join-Path $targetRoot "WorkflowEnhancerCEP"
$logDir = Join-Path $env:LOCALAPPDATA "WFV3\install_logs"
$installTitle = "Installing WorkFlowEnhancer Tools & Assets"
$script:copiedBytes = 0
$script:totalBytes = 1
$script:lastShownPercent = -1
$script:lastShownStatus = ""

function Format-InstallMB($bytes) {
  return "{0:N1}" -f ([double]$bytes / 1MB)
}

function Fit-InstallText($text, $width) {
  $value = [string]$text
  if ($value.Length -gt $width) {
    if ($width -le 3) {
      return $value.Substring(0, $width)
    }
    return $value.Substring(0, $width - 3) + "..."
  }
  return $value.PadRight($width)
}

function New-InstallBar($percent) {
  $width = 30
  $filled = [Math]::Floor(($percent / 100.0) * $width)
  $filled = [Math]::Max(0, [Math]::Min($width, [int]$filled))
  return "[" + ("#" * $filled) + ("-" * ($width - $filled)) + "]"
}

function Show-InstallProgress($percent, $status) {
  $safePercent = [Math]::Max(0, [Math]::Min(100, [int]$percent))
  $safeStatus = [string]$status
  if ($safePercent -eq $script:lastShownPercent -and $safeStatus -eq $script:lastShownStatus -and $safePercent -lt 100) {
    return
  }
  $script:lastShownPercent = $safePercent
  $script:lastShownStatus = $safeStatus
  $done = Format-InstallMB $script:copiedBytes
  $total = Format-InstallMB $script:totalBytes
  $contentWidth = 58
  $border = "+" + ("-" * ($contentWidth + 2)) + "+"
  $bar = New-InstallBar $safePercent
  $barLine = "{0} {1,3}%" -f $bar, $safePercent
  $sizeLine = "{0} / {1} MB" -f $done, $total

  Clear-Host
  Write-Host $border
  Write-Host ("| {0} |" -f (Fit-InstallText $installTitle $contentWidth))
  Write-Host $border
  Write-Host ("| {0} |" -f (Fit-InstallText $barLine $contentWidth))
  Write-Host ("| {0} |" -f (Fit-InstallText $sizeLine $contentWidth))
  Write-Host ("| {0} |" -f (Fit-InstallText $safeStatus $contentWidth))
  Write-Host $border
}

function Get-LiveCounterEndpoint($basePath) {
  try {
    $config = Join-Path $basePath "js\live-counter-config.js"
    if (!(Test-Path -LiteralPath $config)) {
      return ""
    }
    $text = Get-Content -LiteralPath $config -Raw
    if ($text -match 'endpoint\s*:\s*"([^"]+)"') {
      return $Matches[1]
    }
  } catch {}
  return ""
}

function Get-LiveCounterInstallId {
  try {
    $dir = Join-Path $env:LOCALAPPDATA "WFV3"
    [System.IO.Directory]::CreateDirectory($dir) | Out-Null
    $file = Join-Path $dir "live_counter_install_id.txt"
    if (Test-Path -LiteralPath $file) {
      $existing = (Get-Content -LiteralPath $file -Raw).Trim()
      if ($existing -match '^[a-zA-Z0-9_.-]{12,80}$') {
        return $existing
      }
    }
    $id = "wf_" + ([guid]::NewGuid().ToString("N"))
    Set-Content -LiteralPath $file -Value $id -Encoding ASCII
    return $id
  } catch {
    return "wf_" + ([guid]::NewGuid().ToString("N"))
  }
}

function Send-LiveCounterEvent($action, $basePath) {
  try {
    $endpoint = Get-LiveCounterEndpoint $basePath
    if ([string]::IsNullOrWhiteSpace($endpoint)) {
      return
    }
    $installId = Get-LiveCounterInstallId
    $query = @(
      "action=$([uri]::EscapeDataString($action))",
      "installId=$([uri]::EscapeDataString($installId))",
      "version=$([uri]::EscapeDataString('V3.1.5'))",
      "platform=$([uri]::EscapeDataString('windows'))",
      "source=$([uri]::EscapeDataString('installer'))",
      "ts=$([uri]::EscapeDataString([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString()))"
    ) -join "&"
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri ($endpoint + "?" + $query) -UseBasicParsing -TimeoutSec 8 | Out-Null
  } catch {}
}

function Add-AfterEffectsInstallPath($items, $candidate, $source) {
  try {
    if ([string]::IsNullOrWhiteSpace($candidate)) {
      return
    }
    $path = [string]$candidate
    if (Test-Path -LiteralPath (Join-Path $path "Support Files\AfterFX.exe")) {
      $path = Join-Path $path "Support Files"
    } elseif (!(Test-Path -LiteralPath (Join-Path $path "AfterFX.exe"))) {
      return
    }
    $resolved = (Resolve-Path -LiteralPath $path -ErrorAction Stop).Path
    foreach ($item in $items) {
      if ($item.path.Equals($resolved, [System.StringComparison]::OrdinalIgnoreCase)) {
        return
      }
    }
    $version = ""
    if ($resolved -match 'After Effects\s+([0-9]{4}|[0-9.]+)') {
      $version = $Matches[1]
    }
    $items.Add([pscustomobject]@{
      path = $resolved
      version = $version
      source = $source
    }) | Out-Null
  } catch {}
}

function Find-AfterEffectsInstallPaths {
  $items = New-Object System.Collections.ArrayList

  foreach ($root in "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall", "HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall") {
    try {
      Get-ChildItem -LiteralPath $root -ErrorAction SilentlyContinue | ForEach-Object {
        $props = Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue
        if ($props.DisplayName -match 'After Effects') {
          Add-AfterEffectsInstallPath $items $props.InstallLocation "registry"
        }
      }
    } catch {}
  }

  $drives = @()
  try {
    $drives = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" -ErrorAction SilentlyContinue | Select-Object -ExpandProperty DeviceID
  } catch {
    $drives = Get-PSDrive -PSProvider FileSystem | Select-Object -ExpandProperty Root
  }

  foreach ($drive in $drives) {
    $root = ([string]$drive).TrimEnd("\")
    foreach ($base in @(
      "$root\Program Files\Adobe",
      "$root\Program Files (x86)\Adobe",
      "$root\Adobe",
      "$root\Applications",
      "$root\Apps"
    )) {
      try {
        if (Test-Path -LiteralPath $base) {
          Get-ChildItem -LiteralPath $base -Directory -Filter "Adobe After Effects*" -ErrorAction SilentlyContinue |
            ForEach-Object { Add-AfterEffectsInstallPath $items $_.FullName "drive-common" }
        }
      } catch {}
    }

    try {
      Get-ChildItem -LiteralPath ($root + "\") -Directory -Filter "Adobe After Effects*" -ErrorAction SilentlyContinue |
        ForEach-Object { Add-AfterEffectsInstallPath $items $_.FullName "drive-root" }
    } catch {}

    try {
      Get-ChildItem -LiteralPath ($root + "\") -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'Adobe|After|Effects|Apps|Program|Creative' } |
        ForEach-Object {
          try {
            Get-ChildItem -LiteralPath $_.FullName -Directory -Filter "Adobe After Effects*" -ErrorAction SilentlyContinue |
              ForEach-Object { Add-AfterEffectsInstallPath $items $_.FullName "drive-scan" }
          } catch {}
        }
    } catch {}
  }

  return $items.ToArray()
}

function Save-AfterEffectsInstallPaths {
  try {
    Show-InstallProgress 63 "Scanning drives for After Effects"
    $items = Find-AfterEffectsInstallPaths
    $payload = [pscustomobject]@{
      savedAt = [DateTimeOffset]::UtcNow.ToString("o")
      installations = $items
    }
    foreach ($base in @($env:LOCALAPPDATA, $env:APPDATA)) {
      if ([string]::IsNullOrWhiteSpace($base)) {
        continue
      }
      $dir = Join-Path $base "WFV3"
      [System.IO.Directory]::CreateDirectory($dir) | Out-Null
      $file = Join-Path $dir "ae_install_paths.json"
      $payload | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $file -Encoding UTF8
    }
    Show-InstallProgress 66 ("Found " + $items.Count + " After Effects install(s)")
  } catch {
    Show-InstallProgress 66 "After Effects scan skipped"
  }
}

function Copy-ExtensionWithProgress($from, $to) {
  $files = Get-ChildItem -LiteralPath $from -Recurse -File
  $script:totalBytes = 0
  foreach ($file in $files) {
    $script:totalBytes += [Int64]$file.Length
  }
  if ($script:totalBytes -le 0) {
    $script:totalBytes = 1
  }
  $script:copiedBytes = 0
  foreach ($file in $files) {
    $relative = $file.FullName.Substring($from.Length).TrimStart("\", "/")
    $destination = Join-Path $to $relative
    $destinationDir = [System.IO.Path]::GetDirectoryName($destination)
    [System.IO.Directory]::CreateDirectory($destinationDir) | Out-Null
    [System.IO.File]::Copy($file.FullName, $destination, $true)
    $script:copiedBytes += [Int64]$file.Length
    $percent = 5 + [Math]::Floor(($script:copiedBytes / [double]$script:totalBytes) * 50)
    Show-InstallProgress $percent "Copying extension files"
  }
}

function Invoke-QuietInstallStep($label, $startPercent, $endPercent, $exe, $arguments, $logName) {
  if (!(Test-Path -LiteralPath $exe)) {
    return $false
  }
  $stdout = Join-Path $logDir ($logName + ".out.log")
  $stderr = Join-Path $logDir ($logName + ".err.log")
  Remove-Item -LiteralPath $stdout, $stderr -Force -ErrorAction SilentlyContinue
  Show-InstallProgress $startPercent $label
  $process = Start-Process -FilePath $exe -ArgumentList $arguments -RedirectStandardOutput $stdout -RedirectStandardError $stderr -NoNewWindow -PassThru
  $shown = [int]$startPercent
  while (-not $process.HasExited) {
    Start-Sleep -Milliseconds 850
    if ($shown -lt ($endPercent - 1)) {
      $shown++
    }
    Show-InstallProgress $shown $label
  }
  $process.WaitForExit()
  if ($process.ExitCode -ne 0) {
    Show-InstallProgress $endPercent "Some assets will finish on first use"
    return $false
  }
  Show-InstallProgress $endPercent $label
  return $true
}

try {
  Clear-Host
  Write-Host $installTitle
  Write-Host ""
  Show-InstallProgress 0 "Starting"

  New-Item -ItemType Directory -Force -Path $targetRoot | Out-Null
  New-Item -ItemType Directory -Force -Path $logDir | Out-Null

  $resolvedSource = (Resolve-Path -LiteralPath $source).Path
  $sourceIsTarget = $false
  if (Test-Path -LiteralPath $target) {
    $resolvedTarget = (Resolve-Path -LiteralPath $target).Path
    if ($resolvedSource.Equals($resolvedTarget, [System.StringComparison]::OrdinalIgnoreCase)) {
      $sourceIsTarget = $true
    }
    Show-InstallProgress 2 "Preparing installed files"
    Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
      Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith((Join-Path $target "python"), [System.StringComparison]::OrdinalIgnoreCase) } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 500
    if (-not $sourceIsTarget) {
      Remove-Item -LiteralPath $target -Recurse -Force
    }
  }

  if (-not $sourceIsTarget) {
    [System.IO.Directory]::CreateDirectory($target) | Out-Null
    Copy-ExtensionWithProgress $resolvedSource $target
  } else {
    Show-InstallProgress 55 "Files already in place"
  }

  Remove-Item -LiteralPath `
    (Join-Path $target "install_mac.command"), `
    (Join-Path $target "uninstall_mac.command"), `
    (Join-Path $target "README_MAC_INSTALL.txt"), `
    (Join-Path $target "MAC_OPEN_IF_BLOCKED.txt") `
    -Force -ErrorAction SilentlyContinue

  Show-InstallProgress 60 "Preparing Adobe extension access"
  foreach ($v in 8,9,10,11,12,13,14,15,16,17) {
    $key = "HKCU:\Software\Adobe\CSXS.$v"
    New-Item -Path $key -Force | Out-Null
    New-ItemProperty -Path $key -Name "PlayerDebugMode" -Value "1" -PropertyType String -Force | Out-Null
  }

  Save-AfterEffectsInstallPaths

  $cepCache = Join-Path $env:LOCALAPPDATA "Temp\cep_cache"
  if (Test-Path -LiteralPath $cepCache) {
    Remove-Item -LiteralPath $cepCache -Recurse -Force -ErrorAction SilentlyContinue
  }

  $python = Join-Path $target "python\python.exe"
  $server = Join-Path $target "server\local_whisper_server.py"
  $bgHelper = Join-Path $target "server\bg_remove_helper.py"
  $mediaHelper = Join-Path $target "server\social_media_downloader.py"
  $mediaDeps = Join-Path $env:LOCALAPPDATA "WFV3\media-deps"
  $mediaDownloads = Join-Path ([Environment]::GetFolderPath("UserProfile")) "Downloads\WF V3 Downloads"

  if ((Test-Path -LiteralPath $python) -and (Test-Path -LiteralPath $server)) {
    Invoke-QuietInstallStep -label "Installing Auto Subtitles runtime" -startPercent 68 -endPercent 77 -exe $python -arguments @($server, "--install-deps") -logName "auto_subtitles" | Out-Null
    Invoke-QuietInstallStep -label "Caching Auto Subtitles model" -startPercent 77 -endPercent 82 -exe $python -arguments @($server, "--warmup") -logName "auto_subtitles_model" | Out-Null
  }

  if ((Test-Path -LiteralPath $python) -and (Test-Path -LiteralPath $mediaHelper)) {
    New-Item -ItemType Directory -Force -Path $mediaDeps, $mediaDownloads | Out-Null
    Invoke-QuietInstallStep -label "Caching Download Media tools" -startPercent 82 -endPercent 88 -exe $python -arguments @($mediaHelper, "--install-deps", "--output-dir", $mediaDownloads, "--deps-dir", $mediaDeps) -logName "download_media" | Out-Null
  }

  if ((Test-Path -LiteralPath $python) -and (Test-Path -LiteralPath $bgHelper)) {
    $bgReady = Invoke-QuietInstallStep -label "Installing Auto BG Remover runtime" -startPercent 88 -endPercent 94 -exe $python -arguments @($bgHelper, "--install-deps") -logName "background_remover"
    if ($bgReady) {
      Invoke-QuietInstallStep -label "Caching Auto BG Remover model" -startPercent 94 -endPercent 99 -exe $python -arguments @($bgHelper, "--warmup", "--model", "isnet-general-use") -logName "background_warmup" | Out-Null
    }
  }

  Show-InstallProgress 100 "Installed"
  Send-LiveCounterEvent "install" $target
  Write-Host ""
  Write-Host "Done. Restart After Effects, then open Window > Extensions > WF V3."
  Write-Host "FX Control reads After Effects effects/presets on first Shift+E only. Do not touch AE while it is reading."
  Write-Host "FX Control: select a layer, then press Shift+E."
  exit 0
} catch {
  Write-Host ""
  Write-Host "Install failed."
  Write-Host $_.Exception.Message
  Write-Host "Details were saved to: $logDir"
  exit 1
}

