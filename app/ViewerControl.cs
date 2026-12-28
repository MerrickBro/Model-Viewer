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
        public static readonly string AppDir = Path.GetDirectoryName(typeof(ViewerControl).Assembly.Location);
        static readonly Dictionary<string, string[]> Expansions = new Dictionary<string, string[]>
        {
            { "blockbench", new[] { ".bbmodel" } },
            { "cad", new[] { ".step", ".stp" } },
            { "roblox", new[] { ".rbxm", ".rbxmx", ".rbxl", ".rbxlx" } },
            { "source", new[] { ".mdl" } },
            { "unity", new[] { ".unitypackage" } },
        };
        static readonly string[] Added = Expansions.Keys.Where(id => File.Exists(Path.Combine(AppDir, "ui", "ext", id + ".js"))).ToArray();
        public static readonly string[] Models = new[] { ".obj", ".blend", ".glb", ".gltf", ".stl", ".fbx", ".ply", ".dae", ".3mf", ".vrm", ".vox", ".3ds", ".usdz" }.Concat(Added.SelectMany(id => Expansions[id])).ToArray();
        static readonly HashSet<string> Sides = new HashSet<string>(Models.Concat(new[] { ".mtl", ".bin", ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".tga", ".avif", ".tif", ".tiff", ".dds" }), StringComparer.OrdinalIgnoreCase);
        const int MaxFiles = 4000;
        const string FileHost = "https://files.example/";

        readonly bool preview;
        readonly WebView2 web = new WebView2();
        string pending, first;
        readonly Dictionary<string, Shared> shared = new Dictionary<string, Shared>();
        int opens;
        bool ready;
        static bool loaderSet;
        public static int Debug;

        // -= A folder the page may read from while its model is open =-
        class Shared { public string Folder, Current; public HashSet<string> Files; }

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

        // -= Models, plus an MTL standing in for its OBJ =-
        public static bool Opens(string path)
        {
            var x = Path.GetExtension(path).ToLowerInvariant();
            return x == ".mtl" || Models.Contains(x);
        }

        // -= Start the browser part =-
        public async Task Start(string dataDir)
        {
            if (!loaderSet) { CoreWebView2Environment.SetLoaderDllFolderPath(LoaderDir()); loaderSet = true; }
            Directory.CreateDirectory(dataDir);
            var env = await CoreWebView2Environment.CreateAsync(null, dataDir, Debug > 0 ? new CoreWebView2EnvironmentOptions("--remote-debugging-port=" + Debug) : null);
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
            if (!preview) core.PermissionRequested += (s, e) => { if (e.PermissionKind == CoreWebView2PermissionKind.MultipleAutomaticDownloads) e.State = CoreWebView2PermissionState.Allow; };
            core.NewWindowRequested += (s, e) => e.Handled = true;
            core.NavigationStarting += (s, e) => { if (!e.Uri.StartsWith("https://app.example/")) e.Cancel = true; };
            core.AddWebResourceRequestedFilter(FileHost + "*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += Serve;
            core.SetVirtualHostNameToFolderMapping("app.example", Path.Combine(AppDir, "ui"), CoreWebView2HostResourceAccessKind.Allow);
            core.Navigate("https://app.example/index.html?ext=" + string.Join(",", Added) + (preview ? "&preview" : ""));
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
            shared.Clear();
            Share(path, "folder");
        }

        // -= A second model beside the open one =-
        public void Compare(string path)
        {
            foreach (var old in shared.Keys.Where(k => k != first).ToList()) shared.Remove(old);
            Share(path, "compare");
        }

        void Share(string path, string type)
        {
            var folder = Path.GetDirectoryName(Path.GetFullPath(path));
            var files = Nearby(folder);
            var name = Path.GetFileName(path);
            if (!files.Contains(name)) files.Insert(0, name);
            var id = (++opens).ToString();
            if (type == "folder") first = id;
            shared[id] = new Shared { Folder = folder, Current = name, Files = new HashSet<string>(files) };
            web.CoreWebView2.PostWebMessageAsJson(Json().Serialize(new { type, @base = FileHost + id + "/", files, open = name }));
        }

        // -= A Source model's own data files, and materials of its game folder =-
        static string Extra(Shared from, string rel)
        {
            string current = from.Current, folder = from.Folder;
            if (!current.EndsWith(".mdl", StringComparison.OrdinalIgnoreCase) || rel.Contains("..") || rel.IndexOfAny(new[] { ':', '\\' }) >= 0) return null;
            var x = Path.GetExtension(rel).ToLowerInvariant();
            if (!rel.Contains("/")) return (x == ".vvd" || x == ".vtx") && rel.StartsWith(Path.GetFileNameWithoutExtension(current) + ".", StringComparison.OrdinalIgnoreCase) ? Path.Combine(folder, rel) : null;
            if (!rel.StartsWith("materials/", StringComparison.OrdinalIgnoreCase) || (x != ".vmt" && x != ".vtf")) return null;
            var at = (folder + "\\").LastIndexOf("\\models\\", StringComparison.OrdinalIgnoreCase);
            return Path.Combine(at > 0 ? folder.Substring(0, at + 1) : folder, rel.Replace('/', '\\'));
        }

        // -= Hand listed files to the page, nothing else =-
        void Serve(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            var env = web.CoreWebView2.Environment;
            var parts = new Uri(e.Request.Uri).AbsolutePath.Split(new[] { '/' }, 3);
            var rel = parts.Length == 3 ? Uri.UnescapeDataString(parts[2]) : "";
            const string allow = "Access-Control-Allow-Origin: https://app.example";
            try
            {
                var file = !shared.TryGetValue(parts[1], out var from) ? null : from.Files.Contains(rel) ? Path.Combine(from.Folder, rel.Replace('/', '\\')) : Extra(from, rel);
                if (file == null) throw new FileNotFoundException();
                e.Response = env.CreateWebResourceResponse(new MemoryStream(File.ReadAllBytes(file)), 200, "OK", allow + "\r\nContent-Type: application/octet-stream");
            }
            catch (Exception x) when (x is IOException || x is UnauthorizedAccessException || x is ArgumentException || x is NotSupportedException)
            {
                e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", allow);
            }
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
                    .FirstOrDefault(p => Directory.Exists(p) || Opens(p));
                if (file != null) Dropped?.Invoke(file);
            }
            Told?.Invoke(m);
        }

        public void Tell(object m) { if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsJson(Json().Serialize(m)); }
        public Task<string> State() { return web.CoreWebView2.ExecuteScriptAsync("viewer.state()"); }

        public async Task Snap(string png)
        {
            using (var f = File.Create(png)) await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, f);
        }

        // -= Names from the page, checked against the ones that exist =-
        public static string Components(object list) { return string.Join(",", new[] { "main" }.Concat(((System.Collections.IEnumerable)list).Cast<string>().Where(Expansions.ContainsKey))); }

        // -= First model inside a folder =-
        public static string FirstModel(string dir)
        {
            return Directory.EnumerateFiles(dir).OrderBy(f => f).FirstOrDefault(f => Models.Contains(Path.GetExtension(f).ToLowerInvariant()));
        }
    }
}
