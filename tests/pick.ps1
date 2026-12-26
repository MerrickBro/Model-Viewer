param([string]$File)

# --== TYPE A PATH IN THE APP'S OPEN WINDOW ==--
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
}
"@
$zero = [IntPtr]::Zero
foreach ($i in 1..40) {
  $h = [W]::FindWindow("#32770", "Open"); $e = $h
  foreach ($c in "ComboBoxEx32", "ComboBox", "Edit") { if ($e -ne $zero) { $e = [W]::FindWindowEx($e, $zero, $c, [NullString]::Value) } }
  if ($e -ne $zero) { break }
  Start-Sleep -Milliseconds 500
}
Start-Sleep 1
Write-Host "window $h, name box $e"
[W]::SendMessage($e, 0x0C, $zero, $File) | Out-Null
Start-Sleep -Milliseconds 300
[W]::PostMessage([W]::GetDlgItem($h, 1), 0xF5, $zero, $zero) | Out-Null
