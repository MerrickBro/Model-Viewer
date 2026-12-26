// --== MODEL-VIEWER WINDOW ==--
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace ModelViewer
{
    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if (args.Length == 2 && args[0] == "--update-test") return UpdateTest(args[1]);
            if (args.Length > 2 && args[0] == "--debug") { ViewerControl.Debug = int.Parse(args[1]); args = args.Skip(2).ToArray(); }
            if (args.Length > 2 && args[0] == "--as") { Updater.Now = new Version(args[1]); args = args.Skip(2).ToArray(); }
            var shot = args.Length == 3 && args[0] == "--shot" ? args[2] : null;
            var path = shot != null ? args[1] : args.FirstOrDefault();
            var win = new MainWindow(path, shot);
            Application.Run(win);
            return win.Code;
        }

        // -= Fetch the latest release as if this one were older =-
        static int UpdateTest(string note)
        {
            try
            {
                var got = System.Threading.Tasks.Task.Run(async () => { var r = await Updater.Check(new Version(0, 0)); return r.Version + " " + await Updater.Fetch(r); }).Result;
                File.WriteAllText(note, "now=" + Updater.Now + " got=" + got);
                return 0;
            }
            catch (Exception x) { File.WriteAllText(note, x.ToString()); return 1; }
        }
    }

    class MainWindow : Form
    {
        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int value, int size);

        // --== VARIABLES ==--
        static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MerrickBro", "Model-Viewer");
        readonly ViewerControl view = new ViewerControl(false);
        readonly string shot;
        string current, mode, ready;
        Release found;
        bool busy;
        public int Code;

        public MainWindow(string path, string shot)
        {
            this.shot = shot;
            mode = Updater.Read(Data, "update-mode", "auto");
            Text = "Model-Viewer";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            BackColor = view.BackColor;
            AutoScaleMode = AutoScaleMode.Dpi;
            var area = Screen.FromPoint(Cursor.Position).WorkingArea;
            Size = new Size(Math.Min(1400, area.Width * 4 / 5), Math.Min(900, area.Height * 4 / 5));
            MinimumSize = new Size(480, 360);
            StartPosition = FormStartPosition.CenterScreen;
            view.Dock = DockStyle.Fill;
            Controls.Add(view);
            view.Told += OnTold;
            view.Dropped += p => Open(Directory.Exists(p) ? ViewerControl.FirstModel(p) : p);
            Load += async (s, e) =>
            {
                if (path != null) Open(path);
                try { await view.Start(Path.Combine(Data, "WebView")); }
                catch (Exception x) { Fail(x); }
            };
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            var on = 1;
            DwmSetWindowAttribute(Handle, 20, ref on, 4);
        }

        void Open(string path)
        {
            if (path == null) return;
            if (!File.Exists(path)) { MessageBox.Show(this, "File not found:\n" + path, "Model-Viewer"); return; }
            current = Path.GetFullPath(path);
            Text = Path.GetFileName(path) + " - Model-Viewer";
            view.Open(path);
        }

        void Fail(Exception x)
        {
            Code = 2;
            if (shot == null) MessageBox.Show(this, "The Microsoft Edge WebView2 Runtime could not start.\nInstall it from https://go.microsoft.com/fwlink/p/?LinkId=2124703\n\n" + x.Message, "Model-Viewer");
            else File.WriteAllText(shot + ".txt", x.ToString());
            Close();
        }

        // -= Requests and results from the page =-
        async void OnTold(IDictionary<string, object> m)
        {
            var type = m["type"] as string;
            if (type == "open") BeginInvoke((Action)(() => Pick(Open)));
            if (type == "compare") BeginInvoke((Action)(() => Pick(view.Compare)));
            if (type == "ready" && shot == null)
            {
                Say("idle");
                if (mode != "off" && Updater.Due(Data)) await Look(true);
            }
            if (type == "update") { if (found != null) await Update(); else await Look(false); }
            if (type == "updates")
            {
                mode = m["mode"] as string;
                Updater.Write(Data, "update-mode", mode);
                Say(found != null ? "found" : "idle");
                if (found != null) await Prepare(); else if (mode != "off") await Look(true);
            }
            if (type == "expansions") await Change(ViewerControl.Components(m["list"]));
            if (type == "types") System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("ms-settings:defaultapps?registeredAppMachine=Model-Viewer") { UseShellExecute = true });
            if (type == "shown" || type == "failed") Text = m["name"] + " - Model-Viewer";
            if (shot == null || (type != "shown" && type != "failed")) return;
            await System.Threading.Tasks.Task.Delay(1500);
            await view.Snap(shot);
            File.WriteAllText(shot + ".txt", string.Join(" ", m.Select(k => k.Key + "=" + k.Value)) + " " + await view.State());
            Code = type == "shown" ? 0 : 1;
            Close();
        }

        void Say(string state) { if (!IsDisposed) view.Tell(new { type = "update", mode, state = state == "found" && ready != null && mode == "auto" ? "waiting" : state, now = Updater.Now.ToString(), version = found?.Version.ToString() }); }

        // -= Ask GitHub for a newer release =-
        async System.Threading.Tasks.Task Look(bool quiet)
        {
            if (busy) return;
            busy = true;
            if (!quiet) Say("checking");
            try
            {
                found = await Updater.Check(Updater.Now);
                if (found != null) Updater.Forget(Data);
                Say(found != null ? "found" : quiet ? "idle" : "latest");
            }
            catch (Exception) { Say(quiet ? "idle" : "failed"); }
            busy = false;
            if (found != null) await Prepare();
        }

        // -= Automatic mode: download now, install when the last window closes =-
        async System.Threading.Tasks.Task Prepare()
        {
            if (busy || mode != "auto" || ready != null || Updater.Read(Data, "update-refused", "") == found.Version.ToString()) return;
            busy = true;
            Say("loading");
            try { ready = await Updater.Fetch(found); } catch (Exception) { }
            busy = false;
            Say("found");
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            base.OnFormClosed(e);
            if (ready == null || mode != "auto" || e.CloseReason == CloseReason.WindowsShutDown) return;
            if (System.Diagnostics.Process.GetProcessesByName("Model-Viewer").Length > 1) return;
            try { Updater.InstallQuietly(ready); }
            catch (System.ComponentModel.Win32Exception) { Updater.Write(Data, "update-refused", found.Version.ToString()); }
        }

        // -= Download, then hand over to the installer =-
        new async System.Threading.Tasks.Task Update()
        {
            if (busy) return;
            busy = true;
            Say("loading");
            try { Updater.Install(ready ?? await Updater.Fetch(found), current ?? ""); ready = null; Say("installing"); }
            catch (System.ComponentModel.Win32Exception) { Say("found"); }
            catch (Exception) { Say("failed"); }
            busy = false;
        }

        // -= Add or remove expansions: the installer runs again with the new list =-
        async System.Threading.Tasks.Task Change(string components)
        {
            if (busy) return;
            busy = true;
            Say("loading");
            try { Updater.Install(await Updater.Fetch(await Updater.Check(new Version(0, 0))), current ?? "", components); ready = null; Say("installing"); }
            catch (System.ComponentModel.Win32Exception) { Say(found != null ? "found" : "idle"); }
            catch (Exception) { Say("failed"); }
            busy = false;
        }

        void Pick(Action<string> then)
        {
            var list = string.Join(";", ViewerControl.Models.Concat(new[] { ".mtl" }).Select(x => "*" + x));
            using (var d = new OpenFileDialog { Filter = "3D models|" + list + "|All files|*.*" })
                if (d.ShowDialog(this) == DialogResult.OK) then(d.FileName);
        }
    }
}
