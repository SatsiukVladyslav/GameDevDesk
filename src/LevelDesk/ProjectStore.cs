using System.Globalization;
using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Data.Sqlite;

namespace LevelDesk;

internal sealed class ProjectStore : IDisposable
{
    private const string EmptyBoard = """{"items":[],"view":{"x":80,"y":80,"scale":1}}""";
    private const int FormatId = 0x4C444553;
    private readonly SqliteConnection db;
    public string FileName { get; }
    public string Root => Path.GetDirectoryName(FileName)!;
    public string Title { get; private set; } = "";
    public string MediaSession { get; } = Guid.NewGuid().ToString("N");

    private ProjectStore(string file, bool create, string? title = null, bool metadataOnly = false)
    {
        FileName = Path.GetFullPath(file);
        db = new SqliteConnection(new SqliteConnectionStringBuilder {
            DataSource = FileName, Mode = create ? SqliteOpenMode.ReadWriteCreate : SqliteOpenMode.ReadWrite,
            Pooling = false, DefaultTimeout = 1
        }.ToString());
        try
        {
            db.Open();
            Execute("PRAGMA foreign_keys=ON");
            Execute("PRAGMA locking_mode=EXCLUSIVE");
            Execute("BEGIN EXCLUSIVE");
            int version = Convert.ToInt32(Scalar("PRAGMA user_version"));
            if (!create && (Convert.ToInt32(Scalar("PRAGMA application_id")) != FormatId || version is < 1 or > 7))
                throw new InvalidDataException("Формат або версія проєкту не підтримується.");
            if (!metadataOnly) Initialize(create, title, version);
            Title = (string)Scalar("SELECT title FROM project");
            Execute("COMMIT");
        }
        catch { db.Dispose(); throw; }
    }

    public static ProjectStore Open(string file) => new(file, false);

    public static void RenameFile(string file, string title, Action saveRecent)
    {
        using var store = new ProjectStore(file, false, metadataOnly: true);
        store.Execute("BEGIN IMMEDIATE");
        try
        {
            store.Execute("UPDATE project SET title=$title", ("$title", CleanTitle(title)));
            saveRecent();
            store.Execute("COMMIT");
        }
        catch { store.Execute("ROLLBACK"); throw; }
    }

    private void Initialize(bool create, string? title, int version)
    {
        if (create)
        {
            Execute($"PRAGMA application_id={FormatId}");
            Execute("CREATE TABLE project (title TEXT NOT NULL); CREATE TABLE levels (id TEXT PRIMARY KEY, name TEXT NOT NULL, board TEXT NOT NULL)");
            Execute("INSERT INTO project VALUES ($value)", ("$value", title!));
        }
        if (create || version == 1)
        {
            Execute("""
                CREATE TABLE materials (
                    id TEXT PRIMARY KEY NOT NULL,
                    level_id TEXT NOT NULL REFERENCES levels(id),
                    name TEXT NOT NULL,
                    content TEXT NOT NULL
                );
                """);
        }
        if (version == 2) ConvertTablesToGrids();
        if (version == 5) ConvertTaskDeadlinesToDates();
        if (version < 7)
        {
            Execute("""
                ALTER TABLE levels ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE levels ADD COLUMN board_position INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE materials ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
                UPDATE levels SET position=rowid;
                UPDATE materials SET position=rowid;
                """);
            ConvertDocumentsToPages();
            Execute("PRAGMA user_version=7");
        }
        if (create) AddLevel("Перший рівень");
    }

    public static ProjectStore Create(string parent, string name)
    {
        name = CleanTitle(name);
        if (name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || name.EndsWith('.') ||
            name.Trim('.').Length == 0)
            throw new ArgumentException("Назва містить недопустимі для Windows символи.");
        var target = Path.Combine(parent, name);
        // A sibling staging folder keeps an existing destination intact on collisions.
        return CreateAt(parent, target, name);
    }

    private static ProjectStore CreateAt(string parent, string target, string name)
    {
        string staging = Path.Combine(parent, $".leveldesk-{Guid.NewGuid():N}");
        Directory.CreateDirectory(staging);
        try
        {
            Directory.CreateDirectory(Path.Combine(staging, "assets", "originals"));
            Directory.CreateDirectory(Path.Combine(staging, "assets", "previews"));
            using (var project = new ProjectStore(Path.Combine(staging, "project.leveldesk"), true, name)) { }
            if (Directory.Exists(target) || File.Exists(target))
                throw new IOException("У вибраній папці вже є об’єкт із такою назвою.");
            Directory.Move(staging, target);
        }
        finally { if (Directory.Exists(staging)) Directory.Delete(staging, true); }
        return Open(Path.Combine(target, "project.leveldesk"));
    }

    public static string CleanTitle(string value)
    {
        value = value.Trim();
        if (value.Length is < 1 or > 100) throw new ArgumentException("Введи назву довжиною від 1 до 100 символів.");
        return value;
    }

    private SqliteCommand Command(string sql, params (string Key, string Value)[] args)
    {
        var command = db.CreateCommand();
        command.CommandText = sql;
        foreach (var (key, value) in args) command.Parameters.AddWithValue(key, value);
        return command;
    }
    private void Execute(string sql, params (string, string)[] args)
    {
        using var command = Command(sql, args);
        command.ExecuteNonQuery();
    }
    private object Scalar(string sql)
    {
        using var command = Command(sql);
        return command.ExecuteScalar() ?? throw new InvalidDataException("Відсутні дані проєкту.");
    }
    public string AddLevel(string name)
    {
        string id = Guid.NewGuid().ToString("N");
        Execute("INSERT INTO levels (id,name,board,position) VALUES ($id,$name,$board,(SELECT COALESCE(MAX(position),0)+1 FROM levels))",
            ("$id", id), ("$name", CleanTitle(name)), ("$board", EmptyBoard));
        return id;
    }

    public void RenameLevel(string id, string name)
    {
        using var command = Command("UPDATE levels SET name=$name WHERE id=$id", ("$id", id), ("$name", CleanTitle(name)));
        if (command.ExecuteNonQuery() != 1) throw new InvalidDataException("Рівень не знайдено.");
    }

    public void RemoveLevel(string id)
    {
        Execute("BEGIN IMMEDIATE");
        try
        {
            if (Convert.ToInt64(Scalar("SELECT COUNT(*) FROM levels")) <= 1)
                throw new InvalidOperationException("У проєкті має залишатися хоча б один рівень.");
            Execute("DELETE FROM materials WHERE level_id=$id", ("$id", id));
            using var command = Command("DELETE FROM levels WHERE id=$id", ("$id", id));
            if (command.ExecuteNonQuery() != 1) throw new InvalidDataException("Рівень не знайдено.");
            Execute("COMMIT");
        }
        catch { Execute("ROLLBACK"); throw; }
    }

    public void OrderLevels(JsonElement order) => SaveOrder(
        "SELECT id FROM levels", "UPDATE levels SET position=$position WHERE id=$id", order);

    public void OrderPages(string level, JsonElement order) => SaveOrder(
        "SELECT id FROM materials WHERE level_id=$level UNION ALL SELECT 'board' FROM levels WHERE id=$level",
        "UPDATE materials SET position=$position WHERE id=$id AND level_id=$level", order, level);

    private void SaveOrder(string select, string update, JsonElement order, string? level = null)
    {
        var requested = order.EnumerateArray().Select(value => value.GetString()!).ToArray();
        var scope = level is null ? Array.Empty<(string, string)>() : new[] { ("$level", level) };
        Execute("BEGIN IMMEDIATE");
        try
        {
            var existing = new HashSet<string>();
            using (var query = Command(select, scope))
            using (var reader = query.ExecuteReader())
                while (reader.Read()) existing.Add(reader.GetString(0));
            if (requested.Length != existing.Count || !requested.All(existing.Remove))
                throw new InvalidDataException("Список для впорядкування змінився.");
            for (int index = 0; index < requested.Length; index++)
            {
                string position = index.ToString(CultureInfo.InvariantCulture);
                if (level is not null && requested[index] == "board")
                    Execute("UPDATE levels SET board_position=$position WHERE id=$id", ("$position", position), ("$id", level));
                else
                    Execute(update, [..scope, ("$position", position), ("$id", requested[index])]);
            }
            Execute("COMMIT");
        }
        catch { Execute("ROLLBACK"); throw; }
    }
    public void Save(string id, JsonElement board)
    {
        if (board.GetProperty("items").ValueKind != JsonValueKind.Array ||
            board.GetProperty("view").ValueKind != JsonValueKind.Object)
            throw new InvalidDataException("Дані дошки пошкоджені.");
        using var command = Command("UPDATE levels SET board=$board WHERE id=$id", ("$board", board.GetRawText()), ("$id", id));
        if (command.ExecuteNonQuery() != 1) throw new InvalidDataException("Рівень не знайдено.");
    }
    private void ConvertTablesToGrids()
    {
        var tables = new List<(string Id, string Json)>();
        using (var query = Command("SELECT id,content FROM materials WHERE json_extract(content,'$.kind')='table'"))
        using (var reader = query.ExecuteReader())
            while (reader.Read()) tables.Add((reader.GetString(0), reader.GetString(1)));

        foreach (var (id, json) in tables)
        {
            using var source = JsonDocument.Parse(json);
            var table = source.RootElement;
            var columns = table.GetProperty("columns").EnumerateArray().Select(c => (
                Id: c.GetProperty("id").GetString()!, Name: c.GetProperty("name").GetString()!,
                IsCheck: c.GetProperty("type").GetString() == "check")).ToArray();
            int columnCount = Math.Max(2, columns.Length);
            var rows = new List<object>();
            string[] EmptyCells() => Enumerable.Repeat("", columnCount).ToArray();
            if (columns.Any(c => c.Id != "title" || c.Name != "Назва"))
            {
                var headings = EmptyCells();
                for (int i = 0; i < columns.Length; i++) headings[i] = columns[i].Name;
                rows.Add(new { id = Guid.NewGuid().ToString("N"), cells = headings });
            }
            foreach (var row in table.GetProperty("rows").EnumerateArray())
            {
                var values = row.GetProperty("cells");
                var cells = EmptyCells();
                for (int i = 0; i < columns.Length; i++)
                {
                    bool found = values.TryGetProperty(columns[i].Id, out var value);
                    if (columns[i].IsCheck) cells[i] = found && value.ValueKind == JsonValueKind.True ? "Так" : "Ні";
                    else if (found) cells[i] = value.ToString();
                }
                rows.Add(new { id = row.GetProperty("id").GetString(), cells });
            }
            while (rows.Count < 2) rows.Add(new { id = Guid.NewGuid().ToString("N"), cells = EmptyCells() });
            var grid = JsonSerializer.Serialize(new { kind = "table", columnCount, rows });
            Execute("UPDATE materials SET content=$grid WHERE id=$id", ("$grid", grid), ("$id", id));
        }
    }

    private static bool IsGrid(JsonElement content)
    {
        int width = content.GetProperty("columnCount").GetInt32();
        var rows = content.GetProperty("rows");
        return width > 0 && rows.ValueKind == JsonValueKind.Array && rows.GetArrayLength() > 0 &&
            rows.EnumerateArray().All(row =>
            {
                var cells = row.GetProperty("cells");
                return !string.IsNullOrEmpty(row.GetProperty("id").GetString()) &&
                    cells.ValueKind == JsonValueKind.Array && cells.GetArrayLength() == width &&
                    cells.EnumerateArray().All(cell => cell.ValueKind == JsonValueKind.String);
            });
    }

    private void ConvertTaskDeadlinesToDates()
    {
        var boards = new List<(string Id, string Content)>();
        using (var query = Command("SELECT id,content FROM materials WHERE json_extract(content,'$.kind')='tasks'"))
        using (var reader = query.ExecuteReader())
            while (reader.Read()) boards.Add((reader.GetString(0), reader.GetString(1)));

        foreach (var (id, content) in boards)
        {
            var board = JsonNode.Parse(content)!.AsObject();
            bool changed = false;
            foreach (var category in board["categories"]!.AsArray())
            foreach (var card in category!["cards"]!.AsArray())
            {
                var deadline = card!["due"]!.GetValue<string>();
                string date = deadline.Split('T', 2)[0];
                if (!IsDate(date)) throw new InvalidDataException("Некоректна дата дедлайну.");
                if (date == deadline) continue;
                card["due"] = date;
                changed = true;
            }
            if (changed)
                Execute("UPDATE materials SET content=$content WHERE id=$id", ("$content", board.ToJsonString()), ("$id", id));
        }
    }

    private static bool IsDate(string? date) =>
        DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _);

    private void ConvertDocumentsToPages()
    {
        var documents = new List<(string Id, string Content)>();
        using (var query = Command("SELECT id,content FROM materials WHERE json_extract(content,'$.kind')='document'"))
        using (var reader = query.ExecuteReader())
            while (reader.Read()) documents.Add((reader.GetString(0), reader.GetString(1)));

        static object TextNode(string type, string text, object? attrs = null)
        {
            var inline = new List<object>();
            foreach (var (line, index) in text.Split('\n').Select((line, index) => (line, index)))
            {
                if (index > 0) inline.Add(new { type = "hard_break" });
                if (line.Length > 0) inline.Add(new { type = "text", text = line });
            }
            return new { type, attrs, content = inline };
        }

        foreach (var (id, json) in documents)
        {
            using var document = JsonDocument.Parse(json);
            var nodes = new List<object>();
            foreach (var block in document.RootElement.GetProperty("blocks").EnumerateArray())
            {
                string kind = block.GetProperty("kind").GetString()!;
                string? blockId = block.GetProperty("id").GetString();
                switch (kind)
                {
                    case "image":
                    case "link":
                        nodes.Add(new { type = kind, attrs = block });
                        break;
                    case "list":
                        var items = block.GetProperty("text").GetString()!.Split('\n')
                            .Select(line => new { type = "list_item", content = new[] { TextNode("paragraph", line) } });
                        nodes.Add(new { type = kind, attrs = new { id = blockId }, content = items });
                        break;
                    case "heading":
                    case "paragraph":
                        nodes.Add(TextNode(kind, block.GetProperty("text").GetString()!, new { id = blockId }));
                        break;
                }
            }
            if (nodes.Count == 0) nodes.Add(new { type = "paragraph" });
            var content = JsonSerializer.Serialize(new { kind = "document", page = new { type = "doc", content = nodes } });
            Execute("UPDATE materials SET content=$content WHERE id=$id", ("$content", content), ("$id", id));
        }
    }

    private static bool HasDateDeadlines(JsonElement content) =>
        content.GetProperty("categories").EnumerateArray().All(category =>
            category.GetProperty("cards").EnumerateArray().All(card => IsDate(card.GetProperty("due").GetString())));

    public void SaveMaterial(JsonElement material)
    {
        var content = material.GetProperty("content");
        switch (content.GetProperty("kind").GetString())
        {
            case "document" when content.GetProperty("page").GetProperty("type").GetString() == "doc" &&
                                 content.GetProperty("page").GetProperty("content").ValueKind == JsonValueKind.Array:
            case "tasks" when HasDateDeadlines(content):
            case "timeline" when content.GetProperty("phases").ValueKind == JsonValueKind.Array:
            case "table" when IsGrid(content):
                break;
            default: throw new InvalidDataException("Непідтримуваний вміст матеріалу.");
        }
        using var command = Command("""
            INSERT INTO materials (id,level_id,name,content,position)
            SELECT $id,$level,$name,$content,
                MAX(board_position,COALESCE((SELECT MAX(position) FROM materials WHERE level_id=$level),0))+1
            FROM levels WHERE id=$level
            ON CONFLICT(id) DO UPDATE SET name=excluded.name, content=excluded.content
            WHERE materials.level_id = excluded.level_id
            """, ("$id", material.GetProperty("id").GetString()!),
            ("$level", material.GetProperty("levelId").GetString()!),
            ("$name", CleanTitle(material.GetProperty("name").GetString()!)), ("$content", content.GetRawText()));
        if (command.ExecuteNonQuery() != 1) throw new InvalidDataException("Матеріал належить іншому рівню.");
    }

    public void RemoveMaterial(string id) => Execute("DELETE FROM materials WHERE id=$id", ("$id", id));

    private List<object> ReadMaterials()
    {
        using var command = Command("SELECT id,level_id,name,content,position FROM materials ORDER BY position,rowid");
        using var reader = command.ExecuteReader();
        var materials = new List<object>();
        while (reader.Read())
            materials.Add(new { id = reader.GetString(0), levelId = reader.GetString(1), name = reader.GetString(2),
                content = JsonSerializer.Deserialize<JsonElement>(reader.GetString(3)), position = reader.GetInt64(4) });
        return materials;
    }

    public object Snapshot()
    {
        using var command = Command("SELECT id,name,board,board_position FROM levels ORDER BY position,rowid");
        using var rows = command.ExecuteReader();
        var levels = new List<object>();
        while (rows.Read()) levels.Add(new { id = rows.GetString(0), name = rows.GetString(1),
            board = JsonSerializer.Deserialize<JsonElement>(rows.GetString(2)), boardPosition = rows.GetInt64(3) });
        return new { title = Title, file = FileName, media = $"https://media.leveldesk.example/{MediaSession}/", levels, materials = ReadMaterials() };
    }
    public void Dispose() => db.Dispose();
}
