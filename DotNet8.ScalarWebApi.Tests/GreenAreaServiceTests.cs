using DotNet8.WebApi.Dtos;
using DotNet8.WebApi.Entities;
using DotNet8.WebApi.Services;

namespace DotNet8.ScalarWebApi.Tests;

public class GreenAreaServiceTests
{
    [Fact]
    public async Task UpdateGreenAreaAsync_ReturnsNull_WhenNotOwned()
    {
        await using var context = TestingHelpers.CreateContext();
        var service = new GreenAreaService(context);
        var created = await service.CreateGreenArea(new CreateGreenAreaDto { Name = "Park", Latitude = 1, Longitude = 1 }, userId: 1);

        var result = await service.UpdateGreenAreaAsync(created.Id, new UpdateGreenAreaDto { Name = "New", Latitude = 2, Longitude = 3 }, userId: 2);

        Assert.Null(result);
    }

    [Fact]
    public async Task DeleteGreenAreaAsync_RemovesOwnedArea()
    {
        await using var context = TestingHelpers.CreateContext();
        var service = new GreenAreaService(context);
        var created = await service.CreateGreenArea(new CreateGreenAreaDto { Name = "Park", Latitude = 1, Longitude = 1 }, userId: 1);

        var deleted = await service.DeleteGreenAreaAsync(created.Id, userId: 1);

        Assert.True(deleted);
        Assert.Empty(context.GreenAreas);
    }

    [Fact]
    public async Task DeleteGreenAreaAsync_RemovesTreesInspectionsAndImagesOfArea()
    {
        await using var context = TestingHelpers.CreateContext();
        var service = new GreenAreaService(context);
        var area = await service.CreateGreenArea(new CreateGreenAreaDto { Name = "Park" }, userId: 1);
        var otherArea = await service.CreateGreenArea(new CreateGreenAreaDto { Name = "Friedhof" }, userId: 1);
        var trees = new TreeService(context);
        var tree = await trees.CreateTreeAsync(new CreateTreeDto { Number = 1, GreenAreaId = area.Id, Species = "Linde" }, userId: 1);
        var otherTree = await trees.CreateTreeAsync(new CreateTreeDto { Number = 2, GreenAreaId = otherArea.Id, Species = "Eiche" }, userId: 1);
        var inspections = new InspectionService(context);
        await inspections.CreateInspectionAsync(new CreateInspectionDto { TreeId = tree!.Id, NewInspectionIntervall = 12 }, userId: 1);
        await inspections.CreateInspectionAsync(new CreateInspectionDto { TreeId = otherTree!.Id, NewInspectionIntervall = 12 }, userId: 1);
        context.Images.Add(new Image { TreeId = tree.Id, FileName = "a.jpg", ContentType = "image/jpeg", Data = new byte[] { 1 } });
        await context.SaveChangesAsync();

        var deleted = await service.DeleteGreenAreaAsync(area.Id, userId: 1);

        Assert.True(deleted);
        Assert.Equal(otherTree.Id, context.Trees.Single().Id);
        Assert.Equal(otherTree.Id, context.Inspections.Single().TreeId);
        Assert.Empty(context.Images);
    }

    [Fact]
    public async Task CreateAndUpdate_StoreOptionalContact()
    {
        await using var context = TestingHelpers.CreateContext();
        var service = new GreenAreaService(context);
        var created = await service.CreateGreenArea(new CreateGreenAreaDto
        {
            Name = "Park",
            ContactName = "  Erika Muster ",
            ContactEmail = "erika@example.org"
        }, userId: 1);

        Assert.Equal("Erika Muster", created.ContactName);
        Assert.Equal("erika@example.org", created.ContactEmail);

        var updated = await service.UpdateGreenAreaAsync(created.Id, new UpdateGreenAreaDto
        {
            Name = "Park",
            ContactName = " ",
            ContactEmail = null
        }, userId: 1);

        Assert.NotNull(updated);
        Assert.Null(updated!.ContactName);
        Assert.Null(updated.ContactEmail);
    }
}
