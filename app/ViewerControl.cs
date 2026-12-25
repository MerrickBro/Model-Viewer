// --== THE VIEWER PAGE INSIDE A WINDOWS CONTROL ==--
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ModelViewer
{
    public class ViewerControl : UserControl
    {
        // --== VARIABLES ==--
        public static readonly string[] Models = { ".obj", ".blend", ".glb", ".gltf", ".stl", ".fbx", ".ply", ".dae", ".3mf" };
        static readonly HashSet<string> Sides = new HashSet<string>(Models.Concat(new[] { ".mtl", ".bin", ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".tga", ".avif", ".tif", ".tiff", ".dds" }), StringComparer.OrdinalIgnoreCase);
        const int MaxFiles = 4000;

        public static readonly string AppDir = Path.GetDirectoryName(typeof(ViewerControl).Assembly.Location);
        readonly bool preview;
        readonly WebView2 web = new WebView2();
        string pending;
        int opens;
        bool ready;

        public event Action<IDictionary<string, object>> Told;
        public event Action<string> Dropped;

        public ViewerControl(bool preview)
        {
            this.preview = preview;
            BackColor = Color.FromArgb(8, 14, 22);
            web.DefaultBackgroundColor = BackColor;
            web.Dock = DockStyle.Fill;
            Controls.Add(web);
        }

        // -= Start the browser part =-
        public async Task Start(string dataDir)
        {
            CoreWebView2Environment.SetLoaderDllFolderPath(LoaderDir());
            Directory.CreateDirectory(dataDir);
            var env = await CoreWebView2Environment.CreateAsync(null, dataDir);
            if (IsDisposed) return;
            await web.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var core = web.CoreWebView2;
            var set = core.Settings;
            set.AreDevToolsEnabled = false;
            set.AreDefaultContextMenusEnabled = false;
            set.AreBrowserAcceleratorKeysEnabled = false;
            set.IsStatusBarEnabled = false;
            set.IsZoomControlEnabled = false;
            core.WebMessageReceived += OnMessage;
            core.NewWindowRequested += (s, e) => e.Handled = true;
            core.NavigationStarting += (s, e) => { if (!e.Uri.StartsWith("https://app.example/")) e.Cancel = true; };
            core.SetVirtualHostNameToFolderMapping("app.example", Path.Combine(AppDir, "ui"), CoreWebView2HostResourceAccessKind.Allow);
            core.Navigate("https://app.example/index.html" + (preview ? "?preview" : ""));
        }

        static string LoaderDir()
        {
            var deep = Path.Combine(AppDir, "runtimes", "win-x64", "native");
            return Directory.Exists(deep) ? deep : AppDir;
        }

        // -= Show a model; files beside it are offered as materials and textures =-
        public void Open(string path)
        {
            pending = path;
            if (!ready) return;
            pending = null;
            var dir = Path.GetDirectoryName(Path.GetFullPath(path));
            var host = "m" + ++opens + ".example";
            if (opens > 1) web.CoreWebView2.ClearVirtualHostNameToFolderMapping("m" + (opens - 1) + ".example");
            web.CoreWebView2.SetVirtualHostNameToFolderMapping(host, dir, CoreWebView2HostResourceAccessKind.Allow);
            var files = Nearby(dir);
            var name = Path.GetFileName(path);
            if (!files.Contains(name)) files.Insert(0, name);
            web.CoreWebView2.PostWebMessageAsJson(Json().Serialize(new { type = "folder", @base = "https://" + host + "/", files, open = name }));
        }

        static JavaScriptSerializer Json() { return new JavaScriptSerializer { MaxJsonLength = int.MaxValue }; }

        // -= Models here, plus side files up to two folders down =-
        static List<string> Nearby(string dir)
        {
            var found = new List<string>();
            var seen = 0;
            void Walk(string at, string rel, int depth)
            {
                try
                {
                    foreach (var f in new DirectoryInfo(at).EnumerateFiles().OrderBy(f => f.Name, StringComparer.CurrentCultureIgnoreCase))
                    {
                        if (found.Count >= MaxFiles) return;
                        if (Sides.Contains(f.Extension) && (depth == 0 || !Models.Contains(f.Extension.ToLowerInvariant()))) found.Add(rel + f.Name);
                    }
                    if (depth == 2) return;
                    foreach (var d in new DirectoryInfo(at).EnumerateDirectories())
                    {
                        if (++seen > 200 || found.Count >= MaxFiles) return;
                        if ((d.Attributes & (FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint)) == 0) Walk(d.FullName, rel + d.Name + "/", depth + 1);
                    }
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
            }
            Walk(dir, "", 0);
            return found;
        }

        // -= Messages from the page =-
        void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (!e.Source.StartsWith("https://app.example/")) return;
            var m = Json().Deserialize<Dictionary<string, object>>(e.WebMessageAsJson);
            var type = m["type"] as string;
            if (type == "ready") { ready = true; if (pending != null) Open(pending); }
            if (type == "drop")
            {
                var file = e.AdditionalObjects.OfType<CoreWebView2File>().Select(f => f.Path)
                    .FirstOrDefault(p => Directory.Exists(p) || Models.Contains(Path.GetExtension(p).ToLowerInvariant()));
                if (file != null) Dropped?.Invoke(file);
            }
            Told?.Invoke(m);
        }

        public async Task Snap(string png)
        {
            using (var f = File.Create(png)) await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, f);
        }

        // -= First model inside a folder =-
        public static string FirstModel(string dir)
        {
            return Directory.EnumerateFiles(dir).OrderBy(f => f).FirstOrDefault(f => Models.Contains(Path.GetExtension(f).ToLowerInvariant()));
        }
    }
}
