using DotNet8.WebApi.Dtos;
using DotNet8.WebApi.Entities;
using DotNet8.WebApi.Services;

namespace DotNet8.ScalarWebApi.Tests;

public class ShareLinkServiceTests
{
    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static async Task<(GreenArea area, Tree tree)> SeedAsync(DotNet8.WebApi.Data.AppDbContext context, int userId = 1)
    {
        var area = new GreenArea { Name = "Schulhof", UserId = userId, Latitude = 52.1, Longitude = 7.6 };
        context.GreenAreas.Add(area);
        await context.SaveChangesAsync();

        var tree = new Tree { UserId = userId, GreenAreaId = area.Id, Number = 7, Species = "Linde", NextInspection = new DateTime(2027, 3, 1, 0, 0, 0, DateTimeKind.Utc) };
        context.Trees.Add(tree);
        await context.SaveChangesAsync();
        return (area, tree);
    }

    [Fact]
    public async Task CreateAsync_ReturnsNull_WhenAreaBelongsToSomeoneElse()
    {
        await using var context = TestingHelpers.CreateContext();
        var (area, _) = await SeedAsync(context, userId: 1);
        var service = new ShareLinkService(context);

        var link = await service.CreateAsync(new CreateShareLinkDto { GreenAreaId = area.Id }, userId: 2);

        Assert.Null(link);
        Assert.Empty(context.GreenAreaShareLinks);
    }

    [Fact]
    public async Task CreateAsync_CreatesUniqueUrlSafeTokens_AndOptionalExpiry()
    {
        await using var context = TestingHelpers.CreateContext();
        var (area, _) = await SeedAsync(context);
        var clock = new FixedTimeProvider(new DateTimeOffset(2026, 12, 17, 12, 0, 0, TimeSpan.Zero));
        var service = new ShareLinkService(context, clock);

        var unlimited = await service.CreateAsync(new CreateShareLinkDto { GreenAreaId = area.Id }, userId: 1);
        var limited = await service.CreateAsync(new CreateShareLinkDto { GreenAreaId = area.Id, ExpiresInDays = 30 }, userId: 1);

        Assert.NotNull(unlimited);
        Assert.NotNull(limited);
        Assert.NotEqual(unlimited!.Token, limited!.Token);
        Assert.True(unlimited.Token.Length >= 32);
        Assert.Matches("^[A-Za-z0-9_-]+$", unlimited.Token);
        Assert.Null(unlimited.ExpiresAt);
        Assert.Equal(new DateTime(2027, 1, 16, 12, 0, 0, DateTimeKind.Utc), limited.ExpiresAt);
    }

    [Fact]
    public async Task GetPublicViewAsync_ReturnsOnlyTreesOfSharedArea_WithInspectionsFindingsAndImages()
    {
        await using var context = TestingHelpers.CreateContext();
        var (area, tree) = await SeedAsync(context);
        var otherArea = new GreenArea { Name = "Anderer Kunde", UserId = 1 };
        context.GreenAreas.Add(otherArea);
        await context.SaveChangesAsync();
        context.Trees.Add(new Tree { UserId = 1, GreenAreaId = otherArea.Id, Number = 99, Species = "Eiche" });
        var measure = new ArboriculturalMeasure { UserId = 1, MeasureName = "Totholz entfernen", Description = "bis 3 cm" };
        context.ArboriculturalMeasures.Add(measure);
        context.Inspections.Add(new Inspection
        {
            TreeId = tree.Id,
            UserId = 1,
            PerformedAt = new DateTime(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc),
            IsSafeForTraffic = false,
            Vitality = "2",
            CrownInspection = new CrownInspection { Deadwood = true, DeadwoodDescription = "Starkast über Weg" },
            TrunkInspection = new TrunkInspection(),
            StemBaseInspection = new StemBaseInspection { Cavity = true },
            ArboriculturalMeasures = new List<ArboriculturalMeasure> { measure }
        });
        context.Images.Add(new Image { TreeId = tree.Id, FileName = "a.jpg", ContentType = "image/jpeg", Data = new byte[] { 1, 2 } });
        await context.SaveChangesAsync();

        var service = new ShareLinkService(context);
        var link = await service.CreateAsync(new CreateShareLinkDto { GreenAreaId = area.Id }, userId: 1);

        var view = await service.GetPublicViewAsync(link!.Token);

        Assert.NotNull(view);
        Assert.Equal("Schulhof", view!.Name);
        var publicTree = Assert.Single(view.Trees);
        Assert.Equal(7, publicTree.Number);
        Assert.Single(publicTree.ImageIds);
        var inspection = Assert.Single(publicTree.Inspections);
        Assert.False(inspection.IsSafeForTraffic);
        Assert.Equal("Totholz entfernen", Assert.Single(inspection.Measures).Name);
        Assert.Contains(inspection.Findings, f => f.Section == "crown" && f.Key == "deadwood" && f.Description == "Starkast über Weg");
        Assert.Contains(inspection.Findings, f => f.Section == "stemBase" && f.Key == "cavity");
        Assert.Equal(2, inspection.Findings.Count);

        var stored = Assert.Single(context.GreenAreaShareLinks);
        Assert.Equal(1, stored.AccessCount);
        Assert.NotNull(stored.LastAccessedAt);
    }

    [Fact]
    public async Task GetPublicViewAsync_TreatsNeverInspectedTreesAsWithoutNextDate()
    {
        await using var context = TestingHelpers.CreateContext();
        var (area, tree) = await SeedAsync(context);
        tree.NextInspection = default;
        await context.SaveChangesAsync();
        var service = new ShareLinkService(context);
        var link = await service.CreateAsync(new CreateShareLinkDto { GreenAreaId = area.Id }, userId: 1);

        var view = await service.GetPublicViewAsync(link!.Token);

        Assert.Null(Assert.Single(view!.Trees).NextInspection);
    }

    [Fact]
    public async Task RevokedOrExpiredLinks_GiveNoAccess()
    {
        await using var context = TestingHelpers.CreateContext();
        var (area, _) = await SeedAsync(context);
        var clock = new FixedTimeProvider(new DateTimeOffset(2026, 12, 17, 12, 0, 0, TimeSpan.Zero));
        var service = new ShareLinkService(context, clock);

        var revoked = await service.CreateAsync(new CreateShareLinkDto { GreenAreaId = area.Id }, userId: 1);
        var expiring = await service.CreateAsync(new CreateShareLinkDto { GreenAreaId = area.Id, ExpiresInDays = 7 }, userId: 1);

        Assert.False(await service.RevokeAsync(revoked!.Id, userId: 2));
        Assert.True(await service.RevokeAsync(revoked.Id, userId: 1));
        Assert.Null(await service.GetPublicViewAsync(revoked.Token));

        Assert.NotNull(await service.GetPublicViewAsync(expiring!.Token));
        clock.Now = clock.Now.AddDays(8);
        Assert.Null(await service.GetPublicViewAsync(expiring.Token));

        var listed = await service.GetByGreenAreaAsync(area.Id, userId: 1);
        var onlyExpired = Assert.Single(listed);
        Assert.True(onlyExpired.IsExpired);
    }

    [Fact]
    public async Task GetPublicViewAsync_ReturnsNull_ForUnknownToken()
    {
        await using var context = TestingHelpers.CreateContext();
        var service = new ShareLinkService(context);

        Assert.Null(await service.GetPublicViewAsync("does-not-exist"));
        Assert.Null(await service.GetPublicViewAsync(""));
    }

    [Fact]
    public async Task GetPublicImageAsync_OnlyServesImagesOfSharedArea()
    {
        await using var context = TestingHelpers.CreateContext();
        var (area, tree) = await SeedAsync(context);
        var otherArea = new GreenArea { Name = "Fremd", UserId = 1 };
        context.GreenAreas.Add(otherArea);
        await context.SaveChangesAsync();
        var otherTree = new Tree { UserId = 1, GreenAreaId = otherArea.Id, Number = 8 };
        context.Trees.Add(otherTree);
        await context.SaveChangesAsync();
        var ownImage = new Image { TreeId = tree.Id, ContentType = "image/png", Data = new byte[] { 1 } };
        var foreignImage = new Image { TreeId = otherTree.Id, ContentType = "image/png", Data = new byte[] { 2 } };
        context.Images.AddRange(ownImage, foreignImage);
        await context.SaveChangesAsync();

        var service = new ShareLinkService(context);
        var link = await service.CreateAsync(new CreateShareLinkDto { GreenAreaId = area.Id }, userId: 1);

        Assert.NotNull(await service.GetPublicImageAsync(link!.Token, ownImage.Id));
        Assert.Null(await service.GetPublicImageAsync(link.Token, foreignImage.Id));
    }
}
