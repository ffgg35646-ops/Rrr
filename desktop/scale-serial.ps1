$ErrorActionPreference = "SilentlyContinue"
$baud = 9600
while ($true) {
  $found = $false
  $portNames = [System.IO.Ports.SerialPort]::GetPortNames() | Sort-Object
  foreach ($name in $portNames) {
    if ($found) { break }
    $port = $null
    try {
      $port = New-Object System.IO.Ports.SerialPort($name, $baud, [System.IO.Ports.Parity]::None, 8, [System.IO.Ports.StopBits]::One)
      $port.ReadTimeout = 300
      $port.WriteTimeout = 300
      $port.Open()
      $buffer = ""
      $deadline = [DateTime]::UtcNow.AddMilliseconds(1800)
      while ([DateTime]::UtcNow -lt $deadline -and -not $found) {
        try {
          $chunk = $port.ReadExisting()
          if ($chunk) {
            $buffer += $chunk.Replace("`r", "`n")
            while (($newline = $buffer.IndexOf([char]10)) -ge 0) {
              $line = $buffer.Substring(0, $newline).Trim()
              $buffer = $buffer.Substring($newline + 1)
              if ($line -match '(?i)ST\s*,\s*GS\s*,?.*?(-?\s*\d+(?:[.,]\d+)?)\s*(kg|g|lb)' -and $line.Length -lt 160) {
                $found = $true
                [Console]::WriteLine((ConvertTo-Json -Compress @{ type = "connected"; port = $name; baudRate = $baud }))
                [Console]::WriteLine((ConvertTo-Json -Compress @{ type = "data"; port = $name; raw = $line }))
                break
              }
            }
          }
        } catch {}
        Start-Sleep -Milliseconds 80
      }
      if ($found) {
        $lastData = [DateTime]::UtcNow
        while ($port.IsOpen) {
          try {
            $chunk = $port.ReadExisting()
            if ($chunk) {
              $buffer += $chunk.Replace("`r", "`n")
              while (($newline = $buffer.IndexOf([char]10)) -ge 0) {
                $line = $buffer.Substring(0, $newline).Trim()
                $buffer = $buffer.Substring($newline + 1)
                if ($line -match '(?i)ST\s*,\s*GS\s*,?.*?(-?\s*\d+(?:[.,]\d+)?)\s*(kg|g|lb)' -and $line.Length -lt 160) {
                  $lastData = [DateTime]::UtcNow
                  [Console]::WriteLine((ConvertTo-Json -Compress @{ type = "data"; port = $name; raw = $line }))
                }
              }
            }
          } catch {}
          if (([DateTime]::UtcNow - $lastData).TotalSeconds -gt 8) { break }
          Start-Sleep -Milliseconds 80
        }
      }
    } catch {
    } finally {
      if ($found) { [Console]::WriteLine((ConvertTo-Json -Compress @{ type = "disconnected"; port = $name })) }
      if ($port) {
        try { if ($port.IsOpen) { $port.Close() } } catch {}
        try { $port.Dispose() } catch {}
      }
    }
  }
  if (-not $found) { Start-Sleep -Seconds 2 }
}