$ErrorActionPreference = "SilentlyContinue"
$baud = 9600
while ($true) {
  $found = $false
  foreach ($n in 1..32) {
    if ($found) { break }
    $port = $null
    try {
      $name = "COM$n"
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
            $buffer += $chunk
            while ($buffer.Contains([char]10)) {
              $parts = $buffer.Split([char]10, 2)
              $line = $parts[0].Trim()
              $buffer = $parts[1]
              if ($line -match '\d+([.,]\d+)?\s*(kg|g|lb)?' -and $line.Length -lt 160) {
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
              $buffer += $chunk
              while ($buffer.Contains([char]10)) {
                $parts = $buffer.Split([char]10, 2)
                $line = $parts[0].Trim()
                $buffer = $parts[1]
                if ($line -match '\d+([.,]\d+)?\s*(kg|g|lb)?' -and $line.Length -lt 160) {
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
      if ($port) {
        try { if ($port.IsOpen) { $port.Close() } } catch {}
        try { $port.Dispose() } catch {}
      }
    }
  }
  if (-not $found) { Start-Sleep -Seconds 2 }
}