$ErrorActionPreference = "SilentlyContinue"
$baud = 9600
$parity = [System.IO.Ports.Parity]::None
$dataBits = 8
$stopBits = [System.IO.Ports.StopBits]::One

function Send-ScaleEvent($event) {
  $event.timestamp = [DateTime]::UtcNow.ToString("o")
  [Console]::Out.WriteLine((ConvertTo-Json -Compress -Depth 6 $event))
  [Console]::Out.Flush()
}

function Get-RawHex([string]$value) {
  return -join ($value.ToCharArray() | ForEach-Object { ([int][char]$_).ToString("X2") })
}

while ($true) {
  $portNames = @([System.IO.Ports.SerialPort]::GetPortNames() | Sort-Object)
  Send-ScaleEvent @{ type = "scan"; ports = $portNames; baudRate = $baud; parity = "None"; dataBits = $dataBits; stopBits = 1 }

  if (-not $portNames -or $portNames.Count -eq 0) {
    Start-Sleep -Seconds 2
    continue
  }

  $foundScalePort = $false
  foreach ($name in $portNames) {
    if ($foundScalePort) { break }
    $port = $null
    $receivedBytes = $false
    $recognizedWeight = $false
    $announcedWeightConnection = $false
    $buffer = ""
    $lastReceive = [DateTime]::UtcNow
    $probeStarted = $lastReceive
    $probeDeadline = $lastReceive.AddSeconds(5)

    try {
      $port = New-Object System.IO.Ports.SerialPort($name, $baud, $parity, $dataBits, $stopBits)
      $port.Encoding = [System.Text.Encoding]::GetEncoding(28591)
      $port.ReadTimeout = 300
      $port.WriteTimeout = 300
      $port.Open()

      Send-ScaleEvent @{
        type = "port-open"
        port = $name
        baudRate = $baud
        parity = "None"
        dataBits = $dataBits
        stopBits = 1
        message = "تم فتح منفذ COM؛ هذا لا يؤكد وحده أن الميزان يرسل بيانات."
      }

      while ($true) {
        try {
          $chunk = $port.ReadExisting()
          if ($chunk) {
            $receivedBytes = $true
            $lastReceive = [DateTime]::UtcNow
            $raw = [string]$chunk
            $rawHex = Get-RawHex $raw
            $totalByteCount = [int]($rawHex.Length / 2)
            if ($raw.Length -gt 512) { $raw = $raw.Substring(0, 512) }
            if ($rawHex.Length -gt 1024) { $rawHex = $rawHex.Substring(0, 1024) }

            Send-ScaleEvent @{
              type = "raw-data"
              port = $name
              baudRate = $baud
              parity = "None"
              dataBits = $dataBits
              stopBits = 1
              raw = $raw
              rawHex = $rawHex
              byteCount = $totalByteCount
            }

            $buffer += ([string]$chunk).Replace("`r", "`n")
            while (($newline = $buffer.IndexOf([char]10)) -ge 0) {
              $line = $buffer.Substring(0, $newline).Trim()
              $buffer = $buffer.Substring($newline + 1)
              if ($line -and $line.Length -lt 160 -and $line -match '(?i)ST\s*,\s*GS\s*,?.*?(-?\s*\d+(?:[.,]\d+)?)\s*(kg|g|lb)') {
                $recognizedWeight = $true
                $foundScalePort = $true
                if (-not $announcedWeightConnection) {
                  Send-ScaleEvent @{ type = "connected"; port = $name; baudRate = $baud; parity = "None"; dataBits = $dataBits; stopBits = 1 }
                  $announcedWeightConnection = $true
                }
                $weightText = $Matches[1].Trim()
                $weightUnit = $Matches[2].ToLowerInvariant()
                Send-ScaleEvent @{
                  type = "data"
                  port = $name
                  baudRate = $baud
                  parity = "None"
                  dataBits = $dataBits
                  stopBits = 1
                  raw = $line
                  rawHex = (Get-RawHex $line)
                  weightText = $weightText
                  unit = $weightUnit
                }
              }
            }
          }
        } catch {}

        if ($recognizedWeight) {
          if (([DateTime]::UtcNow - $lastReceive).TotalSeconds -gt 8) { break }
        } elseif ($receivedBytes) {
          $quietSeconds = ([DateTime]::UtcNow - $lastReceive).TotalSeconds
          $scanSeconds = ([DateTime]::UtcNow - $probeStarted).TotalSeconds
          if ($quietSeconds -gt 8 -or $scanSeconds -gt 20) { break }
        } elseif ([DateTime]::UtcNow -ge $probeDeadline) {
          break
        }
        Start-Sleep -Milliseconds 80
      }

      $scanResult = if ($recognizedWeight) { "weight-recognized" } elseif ($receivedBytes) { "data-received-unrecognized" } else { "opened-no-data" }
      Send-ScaleEvent @{
        type = "port-closed"
        port = $name
        result = $scanResult
        dataReceived = $receivedBytes
        weightRecognized = $recognizedWeight
        baudRate = $baud
        parity = "None"
        dataBits = $dataBits
        stopBits = 1
      }
    } catch {
      $message = [string]$_.Exception.Message
      if ($message.Length -gt 240) { $message = $message.Substring(0, 240) }
      Send-ScaleEvent @{
        type = "port-error"
        port = $name
        message = $message
        dataReceived = $receivedBytes
        baudRate = $baud
        parity = "None"
        dataBits = $dataBits
        stopBits = 1
      }
    } finally {
      if ($port) {
        try { if ($port.IsOpen) { $port.Close() } } catch {}
        try { $port.Dispose() } catch {}
      }
      if ($recognizedWeight) {
        Send-ScaleEvent @{ type = "disconnected"; port = $name; raw = ""; reason = "لم تصل قراءة وزن جديدة لأكثر من 8 ثوانٍ." }
      }
    }
  }

  Start-Sleep -Milliseconds 350
}
