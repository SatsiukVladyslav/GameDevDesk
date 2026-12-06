using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Windows;
using System.Windows.Interop;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;

namespace LevelDesk;

public partial class MainWindow : Window
{
    private const string AppHost = "app.leveldesk.local";
    private const int DwmCaptionColor = 35;
    private const int DwmTextColor = 36;

    [DllImport("dwmapi.dll", ExactSpelling = true)]
    private static extern int DwmSetWindowAttribute(nint window, int attribute, in uint color, uint size);
    private static readonly string Settings = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LevelDesk");
    private static readonly string SessionPath = Path.Combine(Settings, "session.json");
    private record ProjectSession(string File, string LevelId, string? MaterialId);
    private record AppSession(double Left, double Top, double Width, double Height, bool Maximized, ProjectSession? Project);

    private readonly AppSession? previousSession;
    private bool wasMaximized;
    private ProjectStore? project;
    private bool closingApproved;
    private bool uiReady;
    private ProjectStore Current => project ?? throw new InvalidOperationException("Спочатку відкрий проєкт.");

    public MainWindow()
    {
        InitializeComponent();
        previousSession = ReadSession();
        RestoreWindow();
        StateChanged += (_, _) =>
        {
            if (WindowState != WindowState.Minimized) wasMaximized = WindowState == WindowState.Maximized;
        };
        Loaded += Initialize;
        Closing += OnClosing;
        Closed += (_, _) => { project?.Dispose(); Browser.Dispose(); };
    }

    private static AppSession? ReadSession()
    {
        try { return JsonSerializer.Deserialize<AppSession>(File.ReadAllText(SessionPath)); }
        catch (IOException) { return null; }
        catch (UnauthorizedAccessException) { return null; }
        catch (JsonException) { return null; }
    }

    private void RestoreWindow()
    {
        if (previousSession is not { Width: > 0, Height: > 0 } state) return;
        var screen = new Rect(SystemParameters.VirtualScreenLeft, SystemParameters.VirtualScreenTop,
            SystemParameters.VirtualScreenWidth, SystemParameters.VirtualScreenHeight);
        var bounds = new Rect(state.Left, state.Top, state.Width, state.Height);
        Width = Math.Clamp(bounds.Width, MinWidth, Math.Max(MinWidth, screen.Width));
        Height = Math.Clamp(bounds.Height, MinHeight, Math.Max(MinHeight, screen.Height));
        if (screen.IntersectsWith(bounds))
        {
            WindowStartupLocation = WindowStartupLocation.Manual;
            Left = Math.Clamp(bounds.Left, screen.Left, Math.Max(screen.Left, screen.Right - Width));
            Top = Math.Clamp(bounds.Top, screen.Top, Math.Max(screen.Top, screen.Bottom - Height));
        }
        wasMaximized = state.Maximized;
        if (state.Maximized) WindowState = WindowState.Maximized;
    }

    private void SaveSession(ProjectSession? selection)
    {
        Rect bounds = RestoreBounds;
        if (bounds.IsEmpty) return;
        var state = new AppSession(bounds.Left, bounds.Top, bounds.Width, bounds.Height, wasMaximized, selection);
        Directory.CreateDirectory(Settings);
        string temp = SessionPath + "." + Guid.NewGuid().ToString("N");
        try { File.WriteAllText(temp, JsonSerializer.Serialize(state)); File.Move(temp, SessionPath, true); }
        finally { File.Delete(temp); }
    }

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        if (OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000))
        {
            var window = new WindowInteropHelper(this).Handle;
            DwmSetWindowAttribute(window, DwmCaptionColor, 0x001C1C1Cu, sizeof(uint));
            DwmSetWindowAttribute(window, DwmTextColor, 0x00EEEEEEu, sizeof(uint));
        }
    }

    private async void Initialize(object sender, RoutedEventArgs e)
    {
        try
        {
            Directory.CreateDirectory(Settings);
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Settings, "WebView"));
            await Browser.EnsureCoreWebView2Async(environment);
            var core = Browser.CoreWebView2;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.SetVirtualHostNameToFolderMapping(AppHost, Path.Combine(AppContext.BaseDirectory, "web"),
                CoreWebView2HostResourceAccessKind.Deny);
            core.AddWebResourceRequestedFilter("https://media.leveldesk.example/*", CoreWebView2WebResourceContext.Image);
            core.WebResourceRequested += ServePreview;
            core.NavigationStarting += (_, args) => { args.Cancel = args.Uri != $"https://{AppHost}/index.html"; };
            core.NewWindowRequested += (_, args) => args.Handled = true;
            core.WebMessageReceived += OnMessage;
            core.Navigate($"https://{AppHost}/index.html");
        }
        catch (Exception ex) { MessageBox.Show(this, ex.Message, "Не вдалося запустити GameDevDesk"); Close(); }
    }

    private void ServePreview(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        var path = new Uri(e.Request.Uri).AbsolutePath.Split('/');
        Stream? image = null;
        if (project != null && path.Length == 3 && path[1] == project.MediaSession &&
            path[2].EndsWith(".png", StringComparison.Ordinal) && Guid.TryParseExact(path[2][..^4], "N", out var key))
        {
            try { image = File.OpenRead(Path.Combine(project.Root, "assets", "previews", key.ToString("N") + ".png")); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
        e.Response = Browser.CoreWebView2.Environment.CreateWebResourceResponse(image, image == null ? 404 : 200,
            image == null ? "Not Found" : "OK", image == null ? "Cache-Control: no-store" :
            "Content-Type: image/png\r\nCache-Control: private, max-age=31536000, immutable");
    }

    private void OnClosing(object? sender, CancelEventArgs e)
    {
        if (closingApproved) return;
        if (project == null)
        {
            if (!uiReady) return;
            try { SaveSession(null); }
            catch (IOException ex) { MessageBox.Show(this, ex.Message, "Не вдалося зберегти стан вікна"); }
            catch (UnauthorizedAccessException ex) { MessageBox.Show(this, ex.Message, "Не вдалося зберегти стан вікна"); }
            return;
        }
        e.Cancel = true;
        Browser.CoreWebView2.PostWebMessageAsJson("""{"event":"closing"}""");
    }

    private async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (e.Source != $"https://{AppHost}/index.html") return;
        int id = 0;
        try
        {
            using var message = JsonDocument.Parse(e.WebMessageAsJson);
            var root = message.RootElement;
            id = root.GetProperty("id").GetInt32();
            var data = root.GetProperty("data");
            string Text(string key) => data.GetProperty(key).GetString()!;
            object? result = null;
            switch (root.GetProperty("action").GetString())
            {
                case "home":
                    uiReady = true;
                    var session = previousSession?.Project;
                    result = new { recent = Recent(), session = File.Exists(session?.File) ? session : null };
                    break;
                case "create":
                    var folder = new OpenFolderDialog { Title = "Вибери папку, у якій створити проєкт" };
                    if (folder.ShowDialog(this) == true)
                        result = Activate(ProjectStore.Create(folder.FolderName, Text("name")));
                    break;
                case "open":
                    var dialog = new OpenFileDialog { Filter = "Проєкт GameDevDesk|*.leveldesk", Title = "Відкрити проєкт" };
                    if (dialog.ShowDialog(this) == true) result = Open(dialog.FileName);
                    break;
                case "recent": result = Open(Text("file")); break;
                case "renameProject": result = RenameRecent(Text("file"), Text("name")); break;
                case "leave": ReleaseProject(); result = Recent(); break;
                case "addLevel": result = Current.AddLevel(Text("name")); break;
                case "renameLevel": Current.RenameLevel(Text("id"), Text("name")); break;
                case "removeLevel": Current.RemoveLevel(Text("id")); break;
                case "orderLevels": Current.OrderLevels(data.GetProperty("order")); break;
                case "orderPages": Current.OrderPages(Text("id"), data.GetProperty("order")); break;
                case "save": Current.Save(Text("id"), data.GetProperty("board")); break;
                case "saveMaterial": Current.SaveMaterial(data.GetProperty("material")); break;
                case "removeMaterial": Current.RemoveMaterial(Text("id")); break;
                case "images":
                    var images = new OpenFileDialog { Filter = MediaStore.Filter, Multiselect = true, Title = "Додати референси" };
                    if (images.ShowDialog(this) == true)
                    {
                        string path = Current.Root;
                        var selected = images.FileNames;
                        result = await Task.Run(() => MediaStore.ImportFiles(path, selected));
                    }
                    break;
                case "drop":
                    var paths = e.AdditionalObjects.OfType<CoreWebView2File>().Select(f => f.Path).ToArray();
                    string projectRoot = Current.Root;
                    result = await Task.Run(() => MediaStore.ImportFiles(projectRoot, paths));
                    break;
                case "paste": result = await MediaStore.PasteAsync(Current.Root); break;
                case "close":
                    SaveSession(new ProjectSession(Current.FileName, Text("levelId"), data.GetProperty("materialId").GetString()));
                    closingApproved = true;
                    _ = Dispatcher.InvokeAsync(Close);
                    break;
                default: throw new InvalidOperationException("Невідома команда.");
            }
            Reply(new { id, result });
        }
        catch (Exception ex) { Reply(new { id, error = ex.Message }); }
    }
    private void Reply(object response) => Browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(response));
    private object Open(string file) => project?.FileName == file ? project.Snapshot() : Activate(ProjectStore.Open(file));

    private object Activate(ProjectStore next)
    {
        try
        {
            var snapshot = next.Snapshot();
            var recent = Recent().Where(r => !StringComparer.OrdinalIgnoreCase.Equals(r.File, next.FileName)).ToList();
            recent.Insert(0, new RecentProject(next.Title, next.FileName));
            SaveRecent(recent);
            ReleaseProject();
            project = next;
            Title = $"{next.Title} · GameDevDesk";
            return snapshot;
        }
        catch { next.Dispose(); throw; }
    }
    private void ReleaseProject()
    {
        if (project == null) return;
        project.Dispose();
        project = null;
        Title = "GameDevDesk";
    }
    private record RecentProject(string Title, string File);
    private List<RecentProject> RenameRecent(string file, string name)
    {
        if (project is not null) throw new InvalidOperationException("Спочатку повернись до списку проєктів.");
        var recent = Recent();
        int index = recent.FindIndex(entry => StringComparer.OrdinalIgnoreCase.Equals(entry.File, file));
        if (index < 0) throw new InvalidOperationException("Проєкт відсутній у списку.");
        name = ProjectStore.CleanTitle(name);
        var entry = recent[index];
        recent[index] = entry with { Title = name };
        bool saved = false;
        try
        {
            ProjectStore.RenameFile(entry.File, name, () =>
            {
                SaveRecent(recent);
                saved = true;
            });
        }
        catch when (saved)
        {
            recent[index] = entry;
            SaveRecent(recent);
            throw;
        }
        return recent;
    }

    private static void SaveRecent(IEnumerable<RecentProject> recent)
    {
        string path = Path.Combine(Settings, "recent.json");
        string temp = path + "." + Guid.NewGuid().ToString("N");
        try { File.WriteAllText(temp, JsonSerializer.Serialize(recent.Take(12))); File.Move(temp, path, true); }
        finally { File.Delete(temp); }
    }

    private static List<RecentProject> Recent()
    {
        string path = Path.Combine(Settings, "recent.json");
        return File.Exists(path) ? JsonSerializer.Deserialize<List<RecentProject>>(File.ReadAllText(path)) ?? [] : [];
    }
}
