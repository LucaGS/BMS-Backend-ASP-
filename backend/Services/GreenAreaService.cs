namespace DotNet8.WebApi.Services
{
    using DotNet8.WebApi.Data;
    using DotNet8.WebApi.Dtos;
    using DotNet8.WebApi.Entities;
    using Microsoft.EntityFrameworkCore;

    public class GreenAreaService(AppDbContext context) : IGreenAreaService
    {
        public async Task<GreenArea> CreateGreenArea(CreateGreenAreaDto request, int userId)
        {
            var greenArea = new GreenArea
            {
                Name = request.Name,
                UserId = userId,
                Longitude = request.Longitude,
                Latitude = request.Latitude,
                ContactName = Normalize(request.ContactName),
                ContactEmail = Normalize(request.ContactEmail)
            };

            context.GreenAreas.Add(greenArea);
            await context.SaveChangesAsync();
            return greenArea;
        }

        public async Task<List<GreenArea>> GetGreenAreas(int userId)
        {
            return await context.GreenAreas
                .Where(area => area.UserId == userId)
                .ToListAsync();
        }

        public async Task<GreenArea?> UpdateGreenAreaAsync(int greenAreaId, UpdateGreenAreaDto request, int userId)
        {
            var greenArea = await context.GreenAreas.SingleOrDefaultAsync(area =>
                area.Id == greenAreaId && area.UserId == userId);
            if (greenArea == null)
            {
                return null;
            }

            greenArea.Name = request.Name;
            greenArea.Longitude = request.Longitude;
            greenArea.Latitude = request.Latitude;
            greenArea.ContactName = Normalize(request.ContactName);
            greenArea.ContactEmail = Normalize(request.ContactEmail);

            await context.SaveChangesAsync();
            return greenArea;
        }

        private static string? Normalize(string? value)
        {
            return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        }

        public async Task<bool> DeleteGreenAreaAsync(int greenAreaId, int userId)
        {
            var greenArea = await context.GreenAreas.SingleOrDefaultAsync(area =>
                area.Id == greenAreaId && area.UserId == userId);
            if (greenArea == null)
            {
                return false;
            }

            // Bäume, Kontrollen, Bilder und Freigabelinks hängen nur über Ids an der Fläche (keine Fremdschlüssel):
            // mit entfernen, damit nichts verwaist in Listen, Berichten oder öffentlichen Links auftaucht.
            var treeIds = await context.Trees
                .Where(t => t.GreenAreaId == greenArea.Id && t.UserId == userId)
                .Select(t => t.Id)
                .ToListAsync();
            if (treeIds.Count > 0)
            {
                var inspections = await context.Inspections
                    .Include(i => i.CrownInspection)
                    .Include(i => i.TrunkInspection)
                    .Include(i => i.StemBaseInspection)
                    .Where(i => treeIds.Contains(i.TreeId) && i.UserId == userId)
                    .ToListAsync();
                foreach (var inspection in inspections)
                {
                    context.CrownInspections.Remove(inspection.CrownInspection);
                    context.TrunkInspections.Remove(inspection.TrunkInspection);
                    context.StemBaseInspections.Remove(inspection.StemBaseInspection);
                }
                context.Inspections.RemoveRange(inspections);
                context.Images.RemoveRange(context.Images.Where(img => treeIds.Contains(img.TreeId)));
                context.Trees.RemoveRange(context.Trees.Where(t => treeIds.Contains(t.Id)));
            }
            context.GreenAreaShareLinks.RemoveRange(context.GreenAreaShareLinks.Where(link => link.GreenAreaId == greenArea.Id));

            context.GreenAreas.Remove(greenArea);
            await context.SaveChangesAsync();
            return true;
        }
    }
}
