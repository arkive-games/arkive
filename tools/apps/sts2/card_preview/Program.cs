using System.Collections;
using System.Reflection;
using System.Runtime.Loader;
using System.Text.Json;
using System.Text.Json.Nodes;

if (args.Length != 2)
{
    Console.Error.WriteLine("Usage: CardPreview <game installation> <gdex export>");
    return 1;
}

var install = Path.GetFullPath(args[0]);
var export = Path.GetFullPath(args[1]);
var release = JsonNode.Parse(File.ReadAllText(Path.Combine(install, "release_info.json")))!;
var game = JsonNode.Parse(File.ReadAllText(Path.Combine(export, "meta.json")))!["game"];
var version = release["version"]?.GetValue<string>();
var commit = release["commit"]?.GetValue<string>();
if (version is null || commit is null || game?["version"]?.GetValue<string>() != version ||
    game["commit"]?.GetValue<string>() != commit)
    throw new InvalidOperationException("The gdex export must match the installed game build.");

var assemblyPath = Directory.EnumerateFiles(install, "sts2.dll", SearchOption.AllDirectories).Single();
var context = new AssemblyLoadContext("sts2-card-preview");
context.Resolving += (loadContext, name) =>
{
    var path = Path.Combine(Path.GetDirectoryName(assemblyPath)!, name.Name + ".dll");
    return File.Exists(path) ? loadContext.LoadFromAssemblyPath(path) : null;
};
var assembly = context.LoadFromAssemblyPath(assemblyPath);
var cardModel = assembly.GetType("MegaCrit.Sts2.Core.Models.CardModel", throwOnError: true)!;
var types = assembly.GetTypes();
var cardTypes = types.Where(t => !t.IsAbstract && t.IsSubclassOf(cardModel)
    && !t.Name.StartsWith("Mock", StringComparison.Ordinal)
    && !t.Name.StartsWith("Deprecated", StringComparison.Ordinal)).ToArray();
var modelDb = assembly.GetType("MegaCrit.Sts2.Core.Models.ModelDb", throwOnError: true)!;
// Clones look up their canonical card. Do not initialize non-card game systems.
modelDb.GetMethod("Init", [typeof(Type[])])!.Invoke(null, [cardTypes]);
var getId = modelDb.GetMethod("GetId", [typeof(Type)])!;
var getCard = modelDb.GetMethod("GetById")!.MakeGenericMethod(cardModel);
var cards = new SortedDictionary<string, CardPreview>(StringComparer.Ordinal);
var failures = new SortedDictionary<string, string>(StringComparer.Ordinal);
foreach (var type in cardTypes)
{
    string key = type.Name;
    try
    {
        var id = getId.Invoke(null, [type])!;
        var card = getCard.Invoke(null, [id])!;
        key = (string)Read(id, "Entry");
        var original = Snapshot(card);
        CardFace? upgraded = null;
        if ((bool)Read(card, "IsUpgradable"))
        {
            // A fresh mutable clone has no run or combat modifiers.
            var preview = Call(card, "ToMutable")!;
            Call(preview, "UpgradeInternal");
            upgraded = Snapshot(preview);
        }
        cards.Add(key, new(original, upgraded));
    }
    catch (Exception error)
    {
        var cause = error.GetBaseException();
        failures.Add(key, $"{cause.GetType().Name}: {cause.Message}");
    }
}

var json = JsonSerializer.Serialize(new { gameVersion = version, gameCommit = commit, cards, failures },
    new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = true });
File.WriteAllText(Path.Combine(export, "card-previews.json"), json);
Console.WriteLine($"Card previews: {cards.Count} records, {cards.Values.Count(card => card.Upgraded != null)} upgrades, {failures.Count} unavailable.");
foreach (var (id, error) in failures) Console.Error.WriteLine($"{id}: {error}");
if (failures.Count > 0) return 1;

var epochModel = assembly.GetType("MegaCrit.Sts2.Core.Timeline.EpochModel", throwOnError: true)!;
var thresholds = ((IEnumerable)epochModel.GetProperty("AgnosticUnlocks")!.GetValue(null)!).Cast<object>()
    .ToDictionary(unlock => (string)Read(unlock, "EpochId"), unlock => (int)Read(unlock, "ScoreThreshold"));
var unlocks = new SortedDictionary<string, EpochUnlock>(StringComparer.Ordinal);
foreach (Type epoch in (IEnumerable)epochModel.GetProperty("AllEpochs")!.GetValue(null)!)
{
    var rewards = epoch.GetProperty("Cards", BindingFlags.Static | BindingFlags.Public);
    if (rewards is null) continue;
    var id = (string)Read(Activator.CreateInstance(epoch)!, "Id");
    var cardIds = ((IEnumerable)rewards.GetValue(null)!).Cast<object>().Select(CardId).ToArray();
    unlocks.Add(id, new(cardIds, thresholds.TryGetValue(id, out var score) ? score : null));
}
var unlockJson = JsonSerializer.Serialize(new { gameVersion = version, gameCommit = commit, epochs = unlocks },
    new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = true });
File.WriteAllText(Path.Combine(export, "card-unlocks.json"), unlockJson);
Console.WriteLine($"Card unlocks: {unlocks.Count} epochs, {unlocks.Values.Sum(epoch => epoch.Cards.Length)} rewards.");
return 0;

static object Read(object target, string property) =>
    target.GetType().GetProperty(property, BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic)!.GetValue(target)!;

static object? Call(object target, string method) => target.GetType().GetMethod(method, Type.EmptyTypes)!.Invoke(target, null);

static string CardId(object card) => (string)Read(Read(card, "Id"), "Entry");

static CardFace Snapshot(object card)
{
    var energy = Read(card, "EnergyCost");
    var cost = (bool)Read(energy, "CostsX") ? -2 : (int)Call(energy, "GetResolved")!;
    var variables = new SortedDictionary<string, Variable>(StringComparer.Ordinal);
    foreach (var variable in (IEnumerable)Read(Read(card, "DynamicVars"), "Values"))
        variables.Add((string)Read(variable, "Name"), new((decimal)Read(variable, "BaseValue"), (bool)Read(variable, "WasJustUpgraded")));
    var keywords = ((IEnumerable)Read(card, "Keywords")).Cast<object>()
        .Select(keyword => keyword.ToString()!).Order(StringComparer.Ordinal).ToArray();
    return new(cost, (bool)Read(card, "HasStarCostX") ? -2 : (int)Read(card, "BaseStarCost"),
        (bool)Read(card, "GainsBlock"), (int)Call(card, "GetEnchantedReplayCount")!, keywords, variables);
}

record Variable(decimal Value, bool Highlight);
record CardFace(int Cost, int StarCost, bool GainsBlock, int Replay, string[] Keywords, SortedDictionary<string, Variable> Vars);
record CardPreview(CardFace Base, CardFace? Upgraded);
record EpochUnlock(string[] Cards, int? Score);
