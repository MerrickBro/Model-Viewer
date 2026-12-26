// --== UPDATES FROM GITHUB RELEASES ==--
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace ModelViewer
{
    class Release { public Version Version; public string Url, Sha; }

    static class Updater
    {
        // --== VARIABLES ==--
        const string Latest = "https://api.github.com/repos/MerrickBro/Model-Viewer/releases/latest";
        static readonly TimeSpan Every = TimeSpan.FromHours(3);
        static readonly HttpClient Web = Client();
        public static Version Now = new Version(FileVersionInfo.GetVersionInfo(typeof(Updater).Assembly.Location).FileVersion);

        static HttpClient Client()
        {
            var c = new HttpClient { Timeout = TimeSpan.FromMinutes(5) };
            c.DefaultRequestHeaders.UserAgent.ParseAdd("Model-Viewer");
            c.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
            return c;
        }

        // -= Newest release if it is newer than this one =-
        public static async Task<Release> Check(Version than)
        {
            var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(await Web.GetStringAsync(Latest));
            var v = new Version(((string)d["tag_name"]).TrimStart('v'));
            if (v <= than) return null;
            var a = ((System.Collections.IEnumerable)d["assets"]).Cast<Dictionary<string, object>>().First(x => ((string)x["name"]).EndsWith(".exe"));
            var sha = a.TryGetValue("digest", out var g) ? g as string : null;
            if (sha == null || !sha.StartsWith("sha256:")) throw new InvalidDataException("The release has no checksum");
            return new Release { Version = v, Url = (string)a["browser_download_url"], Sha = sha.Substring(7) };
        }

        // -= Download and compare with the checksum GitHub lists =-
        public static async Task<string> Fetch(Release r)
        {
            Sweep();
            var dir = Path.Combine(Path.GetTempPath(), "Model-Viewer-" + Guid.NewGuid().ToString("N"));
            var bytes = await Web.GetByteArrayAsync(r.Url);
            using (var h = SHA256.Create())
                if (!BitConverter.ToString(h.ComputeHash(bytes)).Replace("-", "").Equals(r.Sha, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("The download does not match its checksum");
            Directory.CreateDirectory(dir);
            var exe = Path.Combine(dir, "Model-Viewer Installer.exe");
            File.WriteAllBytes(exe, bytes);
            return exe;
        }

        // -= Old downloads =-
        static void Sweep()
        {
            foreach (var d in new DirectoryInfo(Path.GetTempPath()).GetDirectories("Model-Viewer-*"))
                try { if (DateTime.UtcNow - d.CreationTimeUtc > TimeSpan.FromDays(1)) d.Delete(true); } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
        }

        // -= Installer closes this window and opens the same model again =-
        public static void Install(string exe, string model, string components = null)
        {
            Process.Start(new ProcessStartInfo(exe, "/SILENT /SUPPRESSMSGBOXES /NORESTART /UPDATED=1 /REOPEN=\"" + model + "\"" + (components == null ? "" : " /COMPONENTS=\"" + components + "\"")) { UseShellExecute = true });
        }

        // -= Installs after the last window closed, without opening it again =-
        public static void InstallQuietly(string exe) { Process.Start(new ProcessStartInfo(exe, "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART") { UseShellExecute = true }); }

        // -= Small notes kept beside the browser data: update mode, refused version =-
        public static string Read(string dir, string name, string other)
        {
            try { return File.ReadAllText(Path.Combine(dir, name)).Trim(); } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { return other; }
        }
        public static void Write(string dir, string name, string text)
        {
            try { Directory.CreateDirectory(dir); File.WriteAllText(Path.Combine(dir, name), text); } catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
        }

        // -= One automatic check every few hours =-
        public static bool Due(string dir)
        {
            var mark = Path.Combine(dir, "update-check");
            try
            {
                if (File.Exists(mark) && DateTime.UtcNow - File.GetLastWriteTimeUtc(mark) < Every && File.ReadAllText(mark) == Now.ToString()) return false;
                Directory.CreateDirectory(dir);
                File.WriteAllText(mark, Now.ToString());
            }
            catch (Exception e) when (e is IOException || e is UnauthorizedAccessException) { }
            return true;
        }
        public static void Forget(string dir) { try { File.Delete(Path.Combine(dir, "update-check")); } catch (IOException) { } }
    }
}
