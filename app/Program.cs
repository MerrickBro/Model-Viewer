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
            var shot = args.Length == 3 && args[0] == "--shot" ? args[2] : null;
            var path = shot != null ? args[1] : args.FirstOrDefault();
            var win = new MainWindow(path, shot);
            Application.Run(win);
            return win.Code;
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
        public int Code;

        public MainWindow(string path, string shot)
        {
            this.shot = shot;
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
            if (type == "open") BeginInvoke((Action)Pick);
            if (type == "shown" || type == "failed") Text = m["name"] + " - Model-Viewer";
            if (shot == null || (type != "shown" && type != "failed")) return;
            await System.Threading.Tasks.Task.Delay(1500);
            await view.Snap(shot);
            File.WriteAllText(shot + ".txt", string.Join(" ", m.Select(k => k.Key + "=" + k.Value)) + " " + await view.State());
            Code = type == "shown" ? 0 : 1;
            Close();
        }

        void Pick()
        {
            var list = string.Join(";", ViewerControl.Models.Select(x => "*" + x));
            using (var d = new OpenFileDialog { Filter = "3D models|" + list + "|All files|*.*" })
                if (d.ShowDialog(this) == DialogResult.OK) Open(d.FileName);
        }
    }
}
