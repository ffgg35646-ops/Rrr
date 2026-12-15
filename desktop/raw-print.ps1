param(
  [Parameter(Mandatory = $true)][string]$PrinterName,
  [Parameter(Mandatory = $true)][string]$FilePath
)
$ErrorActionPreference = "Stop"

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class RrrRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOC_INFO_1 {
    public string pDocName;
    public string pOutputFile;
    public string pDatatype;
  }

  [DllImport("winspool.drv", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool ClosePrinter(IntPtr handle);

  [DllImport("winspool.drv", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern int StartDocPrinter(IntPtr handle, int level, [In] DOC_INFO_1 info);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndDocPrinter(IntPtr handle);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool StartPagePrinter(IntPtr handle);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool EndPagePrinter(IntPtr handle);

  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr handle, byte[] bytes, uint count, out uint written);
}
"@

if (-not (Test-Path -LiteralPath $FilePath -PathType Leaf)) { throw "ملف بيانات الطباعة غير موجود." }

$handle = [IntPtr]::Zero
if (-not [RrrRawPrinter]::OpenPrinter($PrinterName, [ref]$handle, [IntPtr]::Zero)) {
  $code = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
  throw "OpenPrinter failed: $code"
}

$docStarted = $false
$pageStarted = $false
try {
  $doc = New-Object RrrRawPrinter+DOC_INFO_1
  $doc.pDocName = "RRR thermal receipt"
  $doc.pOutputFile = $null
  $doc.pDatatype = "RAW"

  if ([RrrRawPrinter]::StartDocPrinter($handle, 1, $doc) -eq 0) { throw "StartDocPrinter failed" }
  $docStarted = $true

  if (-not [RrrRawPrinter]::StartPagePrinter($handle)) { throw "StartPagePrinter failed" }
  $pageStarted = $true

  $bytes = [System.IO.File]::ReadAllBytes($FilePath)
  [uint32]$written = 0
  $success = [RrrRawPrinter]::WritePrinter($handle, $bytes, [uint32]$bytes.Length, [ref]$written)
  if (-not $success -or $written -ne $bytes.Length) { throw "WritePrinter failed" }
}
finally {
  if ($pageStarted) { [void][RrrRawPrinter]::EndPagePrinter($handle) }
  if ($docStarted) { [void][RrrRawPrinter]::EndDocPrinter($handle) }
  [void][RrrRawPrinter]::ClosePrinter($handle)
}

Write-Output "RAW_PRINT_OK"
