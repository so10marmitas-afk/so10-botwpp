param([string]$Acao, [string]$Nome, [string]$Arquivo)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
if ($Acao -eq 'listar') {
  $l = @(Get-CimInstance Win32_Printer | ForEach-Object { [pscustomobject]@{ nome = $_.Name; padrao = [bool]$_.Default; offline = [bool]$_.WorkOffline } })
  if ($l.Count -eq 0) { '[]' } else { ConvertTo-Json -InputObject $l -Compress }
  exit 0
}
$src = @'
using System;
using System.Runtime.InteropServices;
public static class So10Raw {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO { [MarshalAs(UnmanagedType.LPWStr)] public string pDocName; [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile; [MarshalAs(UnmanagedType.LPWStr)] public string pDataType; }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true)] static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true, ExactSpelling = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true)] static extern int StartDocPrinter(IntPtr h, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true, ExactSpelling = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true, ExactSpelling = true)] static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true, ExactSpelling = true)] static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true, ExactSpelling = true)] static extern bool WritePrinter(IntPtr h, byte[] b, int c, out int w);
  static void Fail(string s) { throw new Exception(s + " (erro " + Marshal.GetLastWin32Error() + ")"); }
  public static void Send(string name, byte[] b) {
    IntPtr h; if (!OpenPrinter(name, out h, IntPtr.Zero)) Fail("Nao abriu a impressora");
    try {
      DOCINFO di = new DOCINFO(); di.pDocName = "Comanda SO 10"; di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) Fail("Nao iniciou a impressao");
      try {
        if (!StartPagePrinter(h)) Fail("Nao iniciou a pagina");
        int w; if (!WritePrinter(h, b, b.Length, out w) || w != b.Length) Fail("Nao enviou a comanda");
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
}
'@
try {
  Add-Type -TypeDefinition $src -Language CSharp
  if ($Acao -eq 'compilar') { 'ok'; exit 0 }
  [So10Raw]::Send($Nome, [IO.File]::ReadAllBytes($Arquivo))
  'ok'
} catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; [Console]::Error.WriteLine($e.Message); exit 1 }
