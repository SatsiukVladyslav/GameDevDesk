using System.IO;
using System.Windows;
using System.Windows.Media.Imaging;

namespace LevelDesk;

internal static class MediaStore
{
    public static readonly string Filter = "Зображення|*.png;*.jpg;*.jpeg;*.bmp;*.gif;*.tif;*.tiff";
    private static readonly HashSet<string> Extensions = new(StringComparer.OrdinalIgnoreCase)
        { ".png", ".jpg", ".jpeg", ".bmp", ".gif", ".tif", ".tiff" };

    public static object ImportFiles(string root, IEnumerable<string> paths)
    {
        var entries = new List<object>();
        var errors = new List<string>();
        foreach (string path in paths)
        {
            try
            {
                string ext = Path.GetExtension(path);
                if (!Extensions.Contains(ext)) throw new InvalidDataException("Непідтримуваний формат.");
                using var source = File.OpenRead(path);
                entries.Add(Store(root, source, ext.ToLowerInvariant(), Path.GetFileName(path)));
            }
            catch (Exception ex) { errors.Add($"{Path.GetFileName(path)} — {ex.Message}"); }
        }
        return new { entries, errors };
    }

    public static Task<object> PasteAsync(string root)
    {
        if (Clipboard.ContainsFileDropList())
        {
            var files = Clipboard.GetFileDropList().Cast<string>().ToArray();
            return Task.Run(() => ImportFiles(root, files));
        }
        var image = Clipboard.GetImage() ?? throw new InvalidDataException("Буфер обміну не містить зображення.");
        image.Freeze();
        return Task.Run<object>(() => {
            using var stream = new MemoryStream();
            WritePng(image, stream);
            stream.Position = 0;
            return new { entries = new[] { Store(root, stream, ".png", "Знімок із буфера") }, errors = Array.Empty<string>() };
        });
    }

    private static object Store(string root, Stream source, string extension, string name)
    {
        var decoder = BitmapDecoder.Create(source, BitmapCreateOptions.DelayCreation, BitmapCacheOption.None);
        int width = decoder.Frames[0].PixelWidth, height = decoder.Frames[0].PixelHeight;
        source.Position = 0;
        var preview = new BitmapImage();
        preview.BeginInit();
        preview.CacheOption = BitmapCacheOption.OnLoad;
        if (width >= height) preview.DecodePixelWidth = Math.Min(width, 2048);
        else preview.DecodePixelHeight = Math.Min(height, 2048);
        preview.StreamSource = source;
        preview.EndInit();
        string key = Guid.NewGuid().ToString("N");
        string originals = Directory.CreateDirectory(Path.Combine(root, "assets", "originals")).FullName;
        string previews = Directory.CreateDirectory(Path.Combine(root, "assets", "previews")).FullName;
        string original = Path.Combine(originals, key + extension);
        string thumbnail = Path.Combine(previews, key + ".png");
        try
        {
            source.Position = 0;
            using (var file = File.Create(original)) source.CopyTo(file);
            using (var file = File.Create(thumbnail)) WritePng(preview, file);
        }
        catch { File.Delete(original); File.Delete(thumbnail); throw; }
        return new { key, name, width, height };
    }

    private static void WritePng(BitmapSource image, Stream output)
    {
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(image));
        encoder.Save(output);
    }
}