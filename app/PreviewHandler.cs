// --== FILE EXPLORER PREVIEW PANE ==--
using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace ModelViewer
{
    // --== SHELL INTERFACES ==--
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [ComImport, Guid("8895b1c6-b41f-4c1c-a562-0d564250836f"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IPreviewHandler
    {
        void SetWindow(IntPtr hwnd, ref RECT rect);
        void SetRect(ref RECT rect);
        void DoPreview();
        void Unload();
        void SetFocus();
        void QueryFocus(out IntPtr hwnd);
        [PreserveSig] int TranslateAccelerator(IntPtr msg);
    }

    [ComImport, Guid("b7d14566-0509-4cce-a71f-0a554233bd9b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IInitializeWithFile
    {
        void Initialize([MarshalAs(UnmanagedType.LPWStr)] string path, uint mode);
    }

    [ComImport, Guid("fc4801a3-2ba9-11cf-a229-00aa003d7352"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IObjectWithSite
    {
        void SetSite([MarshalAs(UnmanagedType.IUnknown)] object site);
        void GetSite(ref Guid iid, out IntPtr site);
    }

    [ComImport, Guid("00000114-0000-0000-c000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IOleWindow
    {
        void GetWindow(out IntPtr hwnd);
        void ContextSensitiveHelp([MarshalAs(UnmanagedType.Bool)] bool enter);
    }

    [ComVisible(true), Guid(Id), ClassInterface(ClassInterfaceType.None), ProgId("ModelViewer.Preview")]
    public class PreviewHandler : IPreviewHandler, IInitializeWithFile, IObjectWithSite, IOleWindow
    {
        public const string Id = "8D0F9C57-3B0E-4E0B-9B53-6A1F7C2E4D90";

        [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr child, IntPtr parent);
        [DllImport("user32.dll")] static extern IntPtr GetFocus();
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
        [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);
        [DllImport("shell32.dll")] static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, [MarshalAs(UnmanagedType.LPWStr)] out string path);

        // --== VARIABLES ==--
        static readonly Guid LocalLow = new Guid("A520A1A4-1780-4FF6-BD18-167343C5AF16");
        ViewerControl view;
        string file;
        IntPtr parent;
        RECT area;
        object site;

        // -= One window thread of our own: Explorer's calls can land on any thread =-
        static readonly Lazy<Control> Ui = new Lazy<Control>(() =>
        {
            Control c = null;
            using (var up = new ManualResetEvent(false))
            {
                var t = new Thread(() =>
                {
                    c = new Control();
                    c.CreateControl();
                    var h = c.Handle;
                    up.Set();
                    Application.Run();
                }) { IsBackground = true };
                t.SetApartmentState(ApartmentState.STA);
                t.Start();
                up.WaitOne();
            }
            return c;
        });
        static void Later(Action a) { Ui.Value.BeginInvoke(a); }

        public void Initialize(string path, uint mode) { file = path; }

        public void SetWindow(IntPtr hwnd, ref RECT rect) { var r = rect; Later(() => { parent = hwnd; area = r; if (view != null) Attach(); }); }

        public void SetRect(ref RECT rect) { var r = rect; Later(() => { area = r; Fit(); }); }

        void Fit() { if (view != null) view.Bounds = Rectangle.FromLTRB(area.Left, area.Top, area.Right, area.Bottom); }

        // -= Put our control inside Explorer's pane =-
        void Attach()
        {
            const int Style = -16, Child = 0x40000000, Popup = unchecked((int)0x80000000);
            var h = view.Handle;
            SetWindowLong(h, Style, (GetWindowLong(h, Style) | Child) & ~Popup);
            SetParent(h, parent);
            Fit();
            view.Visible = true;
        }

        public void DoPreview()
        {
            Later(() =>
            {
                Drop();
                view = new ViewerControl(true) { Visible = false };
                Attach();
                view.Open(file);
                Run(view);
            });
        }

        // -= Browser data goes where a low-trust preview may write =-
        static async void Run(ViewerControl v)
        {
            SHGetKnownFolderPath(LocalLow, 0, IntPtr.Zero, out var low);
            var dir = Path.Combine(low, "MerrickBro", "Model-Viewer");
            var log = Path.Combine(dir, "preview.log");
            try
            {
                Directory.CreateDirectory(dir);
                v.Told += m => { if (m["type"] as string != "ready") Note(log, string.Join(" ", m)); };
                await v.Start(Path.Combine(dir, "WebView"));
            }
            catch (Exception x)
            {
                Note(log, "error " + x);
                if (v.IsDisposed) return;
                v.Controls.Clear();
                v.Controls.Add(new Label { Dock = DockStyle.Fill, ForeColor = Color.FromArgb(255, 176, 192), TextAlign = ContentAlignment.MiddleCenter, Text = "PREVIEW FAILED\n" + x.Message });
            }
        }

        // -= Last result only =-
        static void Note(string log, string text)
        {
            try { File.WriteAllText(log, DateTime.Now.ToString("s") + " " + text); } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
        }

        void Drop() { var v = view; view = null; v?.Dispose(); }

        public void Unload() { Ui.Value.Invoke((Action)Drop); }

        public void SetFocus() { Later(() => view?.Focus()); }
        public void QueryFocus(out IntPtr hwnd) { hwnd = (IntPtr)Ui.Value.Invoke((Func<IntPtr>)GetFocus); }
        public int TranslateAccelerator(IntPtr msg) { return 1; }

        public void SetSite(object s) { site = s; }
        public void GetSite(ref Guid iid, out IntPtr p)
        {
            p = IntPtr.Zero;
            if (site == null) Marshal.ThrowExceptionForHR(unchecked((int)0x80004005));
            var u = Marshal.GetIUnknownForObject(site);
            try { Marshal.ThrowExceptionForHR(Marshal.QueryInterface(u, ref iid, out p)); } finally { Marshal.Release(u); }
        }

        public void GetWindow(out IntPtr hwnd) { hwnd = (IntPtr)Ui.Value.Invoke((Func<IntPtr>)(() => view != null ? view.Handle : IntPtr.Zero)); }
        public void ContextSensitiveHelp(bool enter) { throw new NotImplementedException(); }
    }
}
