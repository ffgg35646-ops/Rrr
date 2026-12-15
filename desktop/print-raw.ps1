param(
  [Parameter(Mandatory=$true)][string]$PrinterName,
  [Parameter(Mandatory=$true)][string]$FilePath
)
$ErrorActionPreference = "Stop"

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
public class RrrRawDocInfo {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
}

public static class RrrRawPrinter {
    [DllImport("winspool.drv", EntryPoint="OpenPrinterW", SetLastError=true, CharSet=CharSet.Unicode)]
    public static extern bool OpenPrinter(string printerName, out IntPtr handle, IntPtr defaults);
    [DllImport("winspool.drv", EntryPoint="ClosePrinter", SetLastError=true)]
    public static extern bool ClosePrinter(IntPtr handle);
    [DllImport("winspool.drv", EntryPoint="StartDocPrinterW", SetLastError=true, CharSet=CharSet.Unicode)]
    public static extern int StartDocPrinter(IntPtr handle, int level, [In] RrrRawDocInfo docInfo);
    [DllImport("winspool.drv", EntryPoint="EndDocPrinter", SetLastError=true)]
    public static extern bool EndDocPrinter(IntPtr handle);
    [DllImport("winspool.drv", EntryPoint="StartPagePrinter", SetLastError=true)]
    public static extern bool StartPagePrinter(IntPtr handle);
    [DllImport("winspool.drv", EntryPoint="EndPagePrinter", SetLastError=true)]
    public static extern bool EndPagePrinter(IntPtr handle);
    [DllImport("winspool.drv", EntryPoint="WritePrinter", SetLastError=true)]
    public static extern bool WritePrinter(IntPtr handle, byte[] bytes, int count, out int written);
}
'@

if (-not (Test-Path -LiteralPath $FilePath -PathType Leaf)) { throw "ملف الطباعة غير موجود." }
$bytes = [System.IO.File]::ReadAllBytes($FilePath)
if ($bytes.Length -eq 0) { throw "بيانات الطباعة فارغة." }

$handle = [IntPtr]::Zero
if (-not [RrrRawPrinter]::OpenPrinter($PrinterName, [ref]$handle, [IntPtr]::Zero)) {
  throw "تعذر فتح الطابعة. Win32=" + [Runtime.InteropServices.Marshal]::GetLastWin32Error()
}

$documentStarted = $false
$pageStarted = $false
try {
  $doc = New-Object RrrRawDocInfo
  $doc.pDocName = "RRR RAW Receipt"
  $doc.pOutputFile = $null
  $doc.pDataType = "RAW"
  $job = [RrrRawPrinter]::StartDocPrinter($handle, 1, $doc)
  if ($job -eq 0) { throw "تعذر بدء مهمة RAW. Win32=" + [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
  $documentStarted = $true

  if (-not [RrrRawPrinter]::StartPagePrinter($handle)) {
    throw "تعذر بدء صفحة الطباعة. Win32=" + [Runtime.InteropServices.Marshal]::GetLastWin32Error()
  }
  $pageStarted = $true

  [int]$written = 0
  if (-not [RrrRawPrinter]::WritePrinter($handle, $bytes, $bytes.Length, [ref]$written)) {
    throw "تعذرت كتابة بيانات الطباعة. Win32=" + [Runtime.InteropServices.Marshal]::GetLastWin32Error()
  }
  if ($written -ne $bytes.Length) { throw "لم تصل كل بيانات الطباعة إلى الطابعة." }
} finally {
  if ($pageStarted) { [void][RrrRawPrinter]::EndPagePrinter($handle) }
  if ($documentStarted) { [void][RrrRawPrinter]::EndDocPrinter($handle) }
  [void][RrrRawPrinter]::ClosePrinter($handle)
}
