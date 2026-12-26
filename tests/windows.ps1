param([string]$Installer)
$ErrorActionPreference = "Stop"

# --== VARIABLES ==--
$root = Split-Path $PSScriptRoot
$models = Join-Path $root "tests\models"
$shots = Join-Path $root "shots"
$app = "$env:ProgramFiles\Model-Viewer\Model-Viewer.exe"
$log = "$env:USERPROFILE\AppData\LocalLow\MerrickBro\Model-Viewer\preview.log"
$bad = @()
New-Item -ItemType Directory -Force $shots | Out-Null
function Check($ok, $what) { Write-Host $(if ($ok) { "PASS" } else { "FAIL" }) $what; if (-not $ok) { $script:bad += $what } }

# --== INSTALL ==--
$old = (Get-Item "HKLM:\Software\Classes\.obj" -ErrorAction SilentlyContinue).GetValue("")
$p = Start-Process (Resolve-Path $Installer) -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/LOG=$shots\install.log" -Wait -PassThru
Check ($p.ExitCode -eq 0 -and (Test-Path $app)) "installs"
$ext = "$env:ProgramFiles\Model-Viewer\ui\ext"
$all = "blockbench", "cad", "roblox", "source", "unity"
function Added { @($all | Where-Object { Test-Path "$ext\$_.js" }) -join "," }
Check ((Added) -eq "") "a first install adds no expansions: $(Added)"
$p = Start-Process (Resolve-Path $Installer) -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/COMPONENTS=main,$($all -join ',')" -Wait -PassThru
Check ((Added) -eq ($all -join ",")) "adds the expansions asked for: $(Added)"
$p = Start-Process (Resolve-Path $Installer) -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART" -Wait -PassThru
Check ((Added) -eq ($all -join ",")) "an update keeps them: $(Added)"

# --== OPEN EVERY FORMAT ==--
$crate = Get-Item "$PSScriptRoot\game\models\props\crate.mdl"
foreach ($f in @(Get-ChildItem $models -File | Where-Object Extension -ne ".json") + $crate) {
  $png = "$shots\open-$($f.Name -replace '\W','-').png"
  $p = Start-Process $app -ArgumentList "--shot", "`"$($f.FullName)`"", "`"$png`"" -PassThru
  $null = $p.Handle
  if (-not $p.WaitForExit(60000)) { $p.Kill() }
  $txt = if (Test-Path "$png.txt") { Get-Content "$png.txt" -Raw } else { "nothing" }
  Check ($p.ExitCode -eq 0 -and $txt -match "missing=0") "opens $($f.Name): $txt"
}

# --== SHELL TEST CODE ==--
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @"
using System; using System.Drawing; using System.IO; using System.Text; using System.Windows.Forms; using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
[ComImport, Guid("8895b1c6-b41f-4c1c-a562-0d564250836f"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPH { void SetWindow(IntPtr h, ref R r); void SetRect(ref R r); void DoPreview(); void Unload(); void SetFocus(); void QueryFocus(out IntPtr h); [PreserveSig] int TA(IntPtr m); }
[ComImport, Guid("b7d14566-0509-4cce-a71f-0a554233bd9b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IWF { void Initialize([MarshalAs(UnmanagedType.LPWStr)] string p, uint m); }
public static class T {
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] static extern int AssocQueryString(int f, int s, string a, string e, StringBuilder o, ref int n);
  [DllImport("ole32.dll", PreserveSig = false)] static extern void CoCreateInstance([In] ref Guid c, IntPtr u, uint ctx, [In] ref Guid i, [MarshalAs(UnmanagedType.IUnknown)] out object o);
  public static string Assoc(int what, string ext, string extra) { var b = new StringBuilder(1024); int n = 1024; return AssocQueryString(0, what, ext, extra, b, ref n) == 0 ? b.ToString() : ""; }
  static void Pump(Func<bool> done, int ms) { var t = Environment.TickCount; while (!done() && Environment.TickCount - t < ms) { Application.DoEvents(); System.Threading.Thread.Sleep(20); } }
  public static string Preview(string clsid, string file, string log, string png) {
    if (File.Exists(log)) File.Delete(log);
    using (var f = new Form { Text = "PREVIEW TEST", ClientSize = new Size(520, 640), StartPosition = FormStartPosition.Manual, Location = new Point(60, 40), TopMost = true }) {
      f.Show(); Pump(() => false, 300);
      Guid c = new Guid(clsid), u = new Guid("00000000-0000-0000-C000-000000000046"); object o;
      CoCreateInstance(ref c, IntPtr.Zero, 4, ref u, out o);
      ((IWF)o).Initialize(file, 0);
      var h = (IPH)o; var r = new R { L = 0, T = 0, Rt = 260, B = 320 };
      h.SetWindow(f.Handle, ref r); h.DoPreview();
      r.Rt = 520; r.B = 640; h.SetRect(ref r);
      Pump(() => File.Exists(log), 45000); Pump(() => false, 1500);
      Grab(f.Bounds, png);
      var t = File.Exists(log) ? File.ReadAllText(log) : "nothing";
      h.Unload(); Marshal.FinalReleaseComObject(o);
      return t;
    }
  }
  public static void Grab(Rectangle b, string png) { using (var m = new Bitmap(b.Width, b.Height)) { using (var g = Graphics.FromImage(m)) g.CopyFromScreen(b.Location, Point.Empty, b.Size); m.Save(png); } }
  public static double Dark(Rectangle b) { using (var m = new Bitmap(b.Width, b.Height)) { using (var g = Graphics.FromImage(m)) g.CopyFromScreen(b.Location, Point.Empty, b.Size); int n = 0, d = 0; for (int x = 0; x < b.Width; x += 8) for (int y = 0; y < b.Height; y += 8) { n++; if (m.GetPixel(x, y).GetBrightness() < 0.75) d++; } return Math.Round((double)d / n, 2); } }
  public static void Screen(string png) { Grab(System.Windows.Forms.Screen.PrimaryScreen.Bounds, png); }
}
"@
$iid = "{8895b1c6-b41f-4c1c-a562-0d564250836f}"

# --== REGISTERED FOR EVERY TYPE ==--
foreach ($x in ".obj", ".mtl", ".blend", ".glb", ".gltf", ".stl", ".fbx", ".ply", ".dae", ".3mf", ".vrm", ".vox", ".3ds", ".usdz", ".bbmodel", ".step", ".stp", ".rbxm", ".rbxmx", ".mdl", ".unitypackage") {
  $exe = [T]::Assoc(2, $x, "open"); $ph = [T]::Assoc(16, $x, $iid)
  Check ($exe -eq $app) "double click $x -> $exe"
  Check ($ph -match "8D0F9C57") "preview $x -> $ph"
}

# --== DOUBLE CLICK ==--
Start-Process "$models\Test Model.obj"
$w = $null
foreach ($i in 1..60) { $w = Get-Process Model-Viewer -ErrorAction SilentlyContinue | Where-Object MainWindowTitle -like "Test Model.obj*"; if ($w) { break }; Start-Sleep -Milliseconds 500 }
Start-Sleep 8
[T]::Screen("$shots\double-click.png")
Check ([bool]$w) "double click opens Test Model.obj"
Get-Process Model-Viewer -ErrorAction SilentlyContinue | Stop-Process -Force

# --== EVERY TOOL, WITH REAL CLICKS IN THE APP ==--
foreach ($i in 1..40) { if (-not (Get-Process msedgewebview2 -ErrorAction SilentlyContinue)) { break }; Start-Sleep -Milliseconds 500 }
Write-Host "BROWSERS LEFT $(@(Get-Process msedgewebview2 -ErrorAction SilentlyContinue).Count)"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9333"
$one = Start-Process $app -ArgumentList "`"$models\ring.glb`"" -WindowStyle Maximized -PassThru
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = ""
foreach ($i in 1..60) { try { $null = Invoke-RestMethod "http://127.0.0.1:9333/json/version" -TimeoutSec 2; break } catch { Start-Sleep -Milliseconds 500 } }
[T]::Screen("$shots\tools-start.png")
$env:CDP = "9333"; $env:SHOTS = $shots
node "$PSScriptRoot\tools.mjs" | Out-Host
Check ($LASTEXITCODE -eq 0) "every tool works in the app"
[T]::Screen("$shots\tools-end.png")
$one | Stop-Process -Force
Start-Sleep 2
foreach ($n in "ring.glb", "ring.stl") {
  $png = "$shots\saved-$($n -replace '\W','-').png"
  if (Test-Path "$env:USERPROFILE\Downloads\$n") { $p = Start-Process $app -ArgumentList "--shot", "`"$env:USERPROFILE\Downloads\$n`"", "`"$png`"" -Wait -PassThru }
  $txt = Get-Content "$png.txt" -Raw -ErrorAction SilentlyContinue
  Check ($txt -match "type=shown" -and $txt -match "triangles=1164") "opens the saved $n`: $txt"
}

# --== PREVIEW THROUGH THE WINDOWS PREVIEW HOST ==--
foreach ($n in "Test Model.obj", "Test Model.mtl", "scene.blend", "ring.glb", "dog.bbmodel", "cube.step", "house.rbxm", "pack.unitypackage") {
  $t = try { [T]::Preview("8D0F9C57-3B0E-4E0B-9B53-6A1F7C2E4D90", "$models\$n", $log, "$shots\preview-$($n -replace '\W','-').png") } catch { "$_" }
  Check ($t -match "type, shown" -and $t -match "missing, 0") "previews $n`: $t"
}

Get-WinEvent -FilterHashtable @{ LogName = "Application"; StartTime = (Get-Date).AddMinutes(-6) } -ErrorAction SilentlyContinue | Where-Object { $_.Message -match "prevhost|Model-Viewer" } | Select-Object -First 5 | ForEach-Object { Write-Host "EVENT $($_.Message)" }

# --== REAL FILE EXPLORER, PREVIEW PANE ON ==--
$k = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Modules\GlobalSettings\DetailsContainer"
New-Item $k -Force | Out-Null
Set-ItemProperty $k DetailsContainer ([byte[]](2, 0, 0, 0, 1, 0, 0, 0)) -Type Binary
Remove-Item $log -ErrorAction SilentlyContinue
Start-Process explorer.exe "`"$models`""
Start-Sleep 5
$pane = (New-Object -ComObject Shell.Application).Windows() | Where-Object { $_.Document.Folder.Self.Path -eq $models } | Select-Object -First 1
if ($pane) { $pane.Width = 960; $pane.Height = 680; $pane.Left = 20; $pane.Top = 10; $pane.Document.SelectItem($pane.Document.Folder.ParseName("Test Model.obj"), 29) }
foreach ($i in 1..50) { if (Test-Path $log) { break }; Start-Sleep -Milliseconds 500 }
Start-Sleep 2
[T]::Screen("$shots\explorer.png")
$t = if (Test-Path $log) { Get-Content $log -Raw } else { "nothing" }
Check ($t -match "type, shown") "File Explorer shows the preview: $t"

# --== SWITCH FILES, THEN REINSTALL WHILE THE PREVIEW IS OPEN ==--
function Seen($name, $shot) {
  Remove-Item $log -ErrorAction SilentlyContinue
  $pane.Document.SelectItem($pane.Document.Folder.ParseName($name), 29)
  foreach ($i in 1..40) { if (Test-Path $log) { break }; Start-Sleep -Milliseconds 500 }
  Start-Sleep 2
  [T]::Screen("$shots\$shot.png")
  $t = if (Test-Path $log) { Get-Content $log -Raw } else { "nothing" }
  $dark = [T]::Dark([Drawing.Rectangle]::new(720, 200, 200, 400))
  Check ($t -match "type, shown" -and $dark -gt 0.8) "$shot (painted $dark): $t"
}
Seen "ring.glb" "switch-1"
Seen "scene.blend" "switch-2"
Seen "Test Model.obj" "switch-3"
function Hosts { Get-CimInstance Win32_Process -Filter "Name='prevhost.exe'" }
Hosts | ForEach-Object { Write-Host "HELPER $($_.ProcessId) $($_.CommandLine)" }
$mine = @(Get-Process prevhost | Where-Object { $_.Modules.ModuleName -contains "WebView2Loader.dll" } | ForEach-Object Id)
$p = Start-Process (Resolve-Path $Installer) -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/LOG=$shots\reinstall.log" -PassThru
$null = $p.Handle
$p.WaitForExit(60000) | Out-Null
$left = @(Hosts | ForEach-Object ProcessId)
Check ($p.ExitCode -eq 0 -and $mine -and -not ($mine | Where-Object { $left -contains $_ }) -and $left) "reinstall closes our preview helper ($mine) and leaves File Explorer's ($left)"
Seen "ring.glb" "reinstall-1"
Seen "Test Model.obj" "reinstall-2"

# --== UPDATE ==--
$note = "$shots\update.txt"
$p = Start-Process $app -ArgumentList "--update-test", "`"$note`"" -Wait -PassThru
$t = Get-Content $note -Raw
Check ($p.ExitCode -eq 0 -and $t -match "got=\d+\.\d+\.\d+ .+Installer\.exe") "downloads and verifies the latest release: $t"
Check ([Diagnostics.FileVersionInfo]::GetVersionInfo($app).FileVersion -eq $env:VERSION) "app version is $env:VERSION"
$one = Start-Process $app -ArgumentList "`"$models\scene.blend`"" -PassThru
Start-Sleep 5
$p = Start-Process (Resolve-Path $Installer) -ArgumentList "/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/UPDATED=1", "/REOPEN=`"$models\scene.blend`"" -PassThru
$again = $null
foreach ($i in 1..60) { $again = Get-Process Model-Viewer -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $one.Id -and $_.MainWindowTitle -like "scene.blend*" }; if ($again) { break }; Start-Sleep -Milliseconds 500 }
Start-Sleep 5
[T]::Screen("$shots\after-update.png")
Check ($one.HasExited -and [bool]$again) "update closes the app and opens the same model again"

# --== AUTOMATIC UPDATE WHEN THE WINDOW CLOSES ==--
Get-Process Model-Viewer -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2
$data = "$env:LOCALAPPDATA\MerrickBro\Model-Viewer"
$latest = [version](Invoke-RestMethod "https://api.github.com/repos/MerrickBro/Model-Viewer/releases/latest").tag_name.TrimStart("v")
function Installed { [version][Diagnostics.FileVersionInfo]::GetVersionInfo($app).FileVersion }
foreach ($mode in "off", "auto") {
  Set-Content "$data\update-mode" $mode
  Remove-Item "$data\update-check" -ErrorAction SilentlyContinue
  $one = Start-Process $app -ArgumentList "--as", "0.0.1", "`"$models\scene.blend`"" -PassThru
  Start-Sleep 15
  [T]::Screen("$shots\update-$mode.png")
  $one.CloseMainWindow() | Out-Null
  $want = if ($mode -eq "auto") { $latest } else { [version]$env:VERSION }
  foreach ($i in 1..40) { if ($mode -eq "auto" -and (Test-Path $app) -and (Installed) -eq $want -and -not (Get-Process "Model-Viewer Installer*" -ErrorAction SilentlyContinue)) { break }; Start-Sleep -Milliseconds 500 }
  Check ($one.HasExited -and (Installed) -eq $want -and -not (Get-Process Model-Viewer -ErrorAction SilentlyContinue)) "updates $mode`: closing leaves $(Installed), wanted $want"
}
$p = Start-Process (Resolve-Path $Installer) -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART" -Wait -PassThru
Check ((Installed) -eq [version]$env:VERSION) "installs over another version"

# --== DROP AN EXPANSION ==--
$p = Start-Process (Resolve-Path $Installer) -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/COMPONENTS=main,unity" -Wait -PassThru
Check ((Added) -eq "unity") "removes expansions no longer picked: $(Added)"
$left = [T]::Assoc(2, ".step", "open"); $pane = [T]::Assoc(16, ".step", $iid); $kept = [T]::Assoc(2, ".unitypackage", "open")
Check ($left -ne $app -and $pane -notmatch "8D0F9C57") ".step is let go: open '$left' preview '$pane'"
Check ($kept -eq $app) ".unitypackage stays: open '$kept'"
foreach ($k in "HKLM\Software\Classes\.step", "HKLM\Software\Classes\SystemFileAssociations\.step", "HKCU\Software\Classes\.step", "HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.step", "HKLM\Software\Classes\.unitypackage") { cmd /c "reg query `"$k`" /s 2>nul" | Where-Object { $_ } | ForEach-Object { "KEY $_" } }
$png = "$shots\without-cad.png"
$p = Start-Process $app -ArgumentList "--shot", "`"$models\cube.step`"", "`"$png`"" -Wait -PassThru
Check ((Get-Content "$png.txt" -Raw) -match "CAD expansion") "says which expansion is missing: $(Get-Content "$png.txt" -Raw)"

# --== UNINSTALL ==--
$p = Start-Process "$env:ProgramFiles\Model-Viewer\unins000.exe" -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART" -Wait -PassThru
Start-Sleep 3
Check (-not (Test-Path $app)) "uninstalls"
$now = (Get-Item "HKLM:\Software\Classes\.obj" -ErrorAction SilentlyContinue).GetValue("")
Check ($now -ne "ModelViewer.File" -and "$now" -eq "$old") ".obj goes back to '$old' (now '$now')"
Check ([T]::Assoc(16, ".obj", $iid) -notmatch "8D0F9C57") "preview is unregistered"

if ($bad) { Write-Host "`n$($bad.Count) FAILED"; exit 1 }
Write-Host "`nALL PASSED"
