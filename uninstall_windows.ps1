$ErrorActionPreference = "Stop"

$target = Join-Path $env:APPDATA "Adobe\CEP\extensions\WorkflowEnhancerCEP"
$cacheRoot = Join-Path $env:LOCALAPPDATA "WFV3"
$autoSubtitles = Join-Path $env:LOCALAPPDATA "AutoAISubtitles"
$cepCache = Join-Path $env:LOCALAPPDATA "Temp\cep_cache"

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
      "version=$([uri]::EscapeDataString('V3.1.3'))",
      "platform=$([uri]::EscapeDataString('windows'))",
      "source=$([uri]::EscapeDataString('uninstaller'))",
      "ts=$([uri]::EscapeDataString([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString()))"
    ) -join "&"
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri ($endpoint + "?" + $query) -UseBasicParsing -TimeoutSec 8 | Out-Null
  } catch {}
}

try {
  Write-Host "Uninstalling WorkFlowEnhancer..."
  Send-LiveCounterEvent "uninstall" $target

  foreach ($path in @($target, $cacheRoot, $autoSubtitles, $cepCache)) {
    if (Test-Path -LiteralPath $path) {
      Write-Host "Removing $path"
      Remove-Item -LiteralPath $path -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  Write-Host ""
  Write-Host "Done. Restart After Effects if it was open."
  exit 0
} catch {
  Write-Host ""
  Write-Host "Uninstall failed."
  Write-Host $_.Exception.Message
  exit 1
}

