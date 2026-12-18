using System.Reflection;
using System.Security.Cryptography;
using DotNet8.WebApi.Data;
using DotNet8.WebApi.Dtos;
using DotNet8.WebApi.Entities;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace DotNet8.WebApi.Services
{
    public class ShareLinkService(AppDbContext context, TimeProvider? timeProvider = null) : IShareLinkService
    {
        public const int MaxExpiresInDays = 3650;
        private const int TokenBytes = 24; // 192 Bit -> 32 Zeichen Base64Url

        private readonly TimeProvider _time = timeProvider ?? TimeProvider.System;

        private DateTime UtcNow => _time.GetUtcNow().UtcDateTime;

        public async Task<ShareLinkDto?> CreateAsync(CreateShareLinkDto request, int userId)
        {
            var ownsArea = await context.GreenAreas
                .AnyAsync(area => area.Id == request.GreenAreaId && area.UserId == userId);
            if (!ownsArea)
            {
                return null;
            }

            var now = UtcNow;
            DateTime? expiresAt = request.ExpiresInDays is > 0
                ? now.AddDays(Math.Min(request.ExpiresInDays.Value, MaxExpiresInDays))
                : null;

            var link = new GreenAreaShareLink
            {
                GreenAreaId = request.GreenAreaId,
                UserId = userId,
                Token = CreateToken(),
                CreatedAt = now,
                ExpiresAt = expiresAt
            };

            context.GreenAreaShareLinks.Add(link);
            await context.SaveChangesAsync();
            return ToDto(link, now);
        }

        public async Task<List<ShareLinkDto>> GetByGreenAreaAsync(int greenAreaId, int userId)
        {
            var now = UtcNow;
            var links = await context.GreenAreaShareLinks
                .Where(link => link.GreenAreaId == greenAreaId && link.UserId == userId && link.RevokedAt == null)
                .OrderByDescending(link => link.CreatedAt)
                .ToListAsync();
            return links.Select(link => ToDto(link, now)).ToList();
        }

        public async Task<bool> RevokeAsync(int shareLinkId, int userId)
        {
            var link = await context.GreenAreaShareLinks
                .SingleOrDefaultAsync(l => l.Id == shareLinkId && l.UserId == userId);
            if (link == null || link.RevokedAt != null)
            {
                return false;
            }

            link.RevokedAt = UtcNow;
            await context.SaveChangesAsync();
            return true;
        }

        public async Task<PublicGreenAreaDto?> GetPublicViewAsync(string token)
        {
            var now = UtcNow;
            var link = await FindActiveLinkAsync(token, now);
            if (link == null)
            {
                return null;
            }

            var area = await context.GreenAreas
                .SingleOrDefaultAsync(a => a.Id == link.GreenAreaId && a.UserId == link.UserId);
            if (area == null)
            {
                return null;
            }

            var trees = await context.Trees
                .Where(t => t.GreenAreaId == area.Id && t.UserId == link.UserId)
                .OrderBy(t => t.Number)
                .ToListAsync();
            var treeIds = trees.Select(t => t.Id).ToList();

            var inspections = await context.Inspections
                .Where(i => treeIds.Contains(i.TreeId) && i.UserId == link.UserId)
                .Include(i => i.CrownInspection)
                .Include(i => i.TrunkInspection)
                .Include(i => i.StemBaseInspection)
                .Include(i => i.ArboriculturalMeasures)
                .AsSplitQuery()
                .ToListAsync();

            // Nur IDs laden, nicht die Bilddaten.
            var images = await context.Images
                .Where(img => treeIds.Contains(img.TreeId))
                .Select(img => new { img.Id, img.TreeId })
                .ToListAsync();

            link.LastAccessedAt = now;
            link.AccessCount += 1;
            await context.SaveChangesAsync();

            return new PublicGreenAreaDto
            {
                Name = area.Name,
                Latitude = area.Latitude,
                Longitude = area.Longitude,
                GeneratedAt = now,
                ExpiresAt = link.ExpiresAt,
                Trees = trees.Select(tree => new PublicTreeDto
                {
                    Id = tree.Id,
                    Number = tree.Number,
                    Species = tree.Species,
                    Latitude = tree.Latitude,
                    Longitude = tree.Longitude,
                    TreeSizeMeters = tree.TreeSizeMeters,
                    CrownDiameterMeters = tree.CrownDiameterMeters,
                    NumberOfTrunks = tree.NumberOfTrunks,
                    TrunkDiameter1 = tree.TrunkDiameter1,
                    // Das Backend speichert fuer nie kontrollierte Baeume DateTime.MinValue.
                    NextInspection = tree.NextInspection.Year < 1900 ? null : tree.NextInspection,
                    ImageIds = images.Where(img => img.TreeId == tree.Id).Select(img => img.Id).OrderBy(id => id).ToList(),
                    Inspections = inspections
                        .Where(i => i.TreeId == tree.Id)
                        .OrderByDescending(i => i.PerformedAt)
                        .Select(ToPublicInspection)
                        .ToList()
                }).ToList()
            };
        }

        public async Task<Image?> GetPublicImageAsync(string token, int imageId)
        {
            var link = await FindActiveLinkAsync(token, UtcNow);
            if (link == null)
            {
                return null;
            }

            var image = await context.Images.SingleOrDefaultAsync(img => img.Id == imageId);
            if (image == null)
            {
                return null;
            }

            var belongsToArea = await context.Trees.AnyAsync(t =>
                t.Id == image.TreeId && t.GreenAreaId == link.GreenAreaId && t.UserId == link.UserId);
            return belongsToArea ? image : null;
        }

        private async Task<GreenAreaShareLink?> FindActiveLinkAsync(string token, DateTime now)
        {
            if (string.IsNullOrWhiteSpace(token) || token.Length > 64)
            {
                return null;
            }

            var link = await context.GreenAreaShareLinks.SingleOrDefaultAsync(l => l.Token == token);
            return link != null && link.IsActive(now) ? link : null;
        }

        private static string CreateToken() =>
            WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(TokenBytes));

        private static ShareLinkDto ToDto(GreenAreaShareLink link, DateTime now) => new()
        {
            Id = link.Id,
            GreenAreaId = link.GreenAreaId,
            Token = link.Token,
            CreatedAt = link.CreatedAt,
            ExpiresAt = link.ExpiresAt,
            LastAccessedAt = link.LastAccessedAt,
            AccessCount = link.AccessCount,
            IsExpired = link.ExpiresAt != null && link.ExpiresAt <= now
        };

        private static PublicInspectionDto ToPublicInspection(Inspection inspection) => new()
        {
            PerformedAt = inspection.PerformedAt,
            IsSafeForTraffic = inspection.IsSafeForTraffic,
            Vitality = inspection.Vitality,
            DevelopmentalStage = inspection.DevelopmentalStage,
            Description = inspection.Description,
            MeasureDeadline = inspection.MeasureDeadline,
            NewInspectionIntervall = inspection.NewInspectionIntervall,
            Measures = inspection.ArboriculturalMeasures
                .OrderBy(m => m.MeasureName)
                .Select(m => new PublicMeasureDto { Name = m.MeasureName, Description = m.Description })
                .ToList(),
            Findings = CollectFindings("crown", inspection.CrownInspection)
                .Concat(CollectFindings("trunk", inspection.TrunkInspection))
                .Concat(CollectFindings("stemBase", inspection.StemBaseInspection))
                .ToList()
        };

        /// <summary>Alle angehakten Merkmale einer Teilkontrolle samt Beschreibung.</summary>
        private static IEnumerable<PublicFindingDto> CollectFindings(string section, object? subInspection)
        {
            if (subInspection == null)
            {
                yield break;
            }

            var type = subInspection.GetType();
            foreach (var property in type.GetProperties(BindingFlags.Public | BindingFlags.Instance))
            {
                if (property.PropertyType != typeof(bool) || property.GetValue(subInspection) is not true)
                {
                    continue;
                }

                var description = type.GetProperty(property.Name + "Description")?.GetValue(subInspection) as string;
                yield return new PublicFindingDto
                {
                    Section = section,
                    Key = char.ToLowerInvariant(property.Name[0]) + property.Name[1..],
                    Description = description ?? string.Empty
                };
            }
        }
    }
}
