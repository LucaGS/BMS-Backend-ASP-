using DotNet8.WebApi.Data;
using DotNet8.WebApi.Entities.Admin;
using DotNet8.WebApi.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DotNet8.WebApi.Controllers.Admin
{
    public class FeatureFlagRequest
    {
        public string Key { get; set; } = string.Empty;
        public string? Description { get; set; }
        public bool Enabled { get; set; }
        public int RolloutPercent { get; set; } = 100;
        public string? PlanKeys { get; set; }
        public string? UserIds { get; set; }
    }

    /// <summary>Feature-Schalter. Die App liest sie über GET /api/Features.</summary>
    [ApiController]
    [Route("api/Admin/FeatureFlags")]
    [Authorize(Policy = AdminPolicy.Name)]
    public class AdminFeatureFlagsController(AppDbContext db, AdminAuditService audit) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> List(CancellationToken ct) =>
            Ok(await db.FeatureFlags.AsNoTracking().OrderBy(f => f.Key).ToListAsync(ct));

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] FeatureFlagRequest request, CancellationToken ct)
        {
            var error = Validate(request);
            if (error != null) return BadRequest(new { detail = error });
            if (await db.FeatureFlags.AnyAsync(f => f.Key == request.Key, ct)) return Conflict(new { detail = "Diesen Schlüssel gibt es schon." });
            var flag = new FeatureFlag();
            Apply(flag, request);
            db.FeatureFlags.Add(flag);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("flag.create", $"flag:{flag.Key}", Describe(flag));
            return Ok(flag);
        }

        [HttpPut("{id:int}")]
        public async Task<IActionResult> Update(int id, [FromBody] FeatureFlagRequest request, CancellationToken ct)
        {
            var flag = await db.FeatureFlags.FirstOrDefaultAsync(f => f.Id == id, ct);
            if (flag == null) return NotFound();
            var error = Validate(request);
            if (error != null) return BadRequest(new { detail = error });
            if (await db.FeatureFlags.AnyAsync(f => f.Key == request.Key && f.Id != id, ct)) return Conflict(new { detail = "Diesen Schlüssel gibt es schon." });
            Apply(flag, request);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("flag.update", $"flag:{flag.Key}", Describe(flag));
            return Ok(flag);
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Delete(int id, CancellationToken ct)
        {
            var flag = await db.FeatureFlags.FirstOrDefaultAsync(f => f.Id == id, ct);
            if (flag == null) return NotFound();
            db.FeatureFlags.Remove(flag);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("flag.delete", $"flag:{flag.Key}");
            return NoContent();
        }

        private static string? Validate(FeatureFlagRequest r)
        {
            if (!AdminPlansController.KeyPattern().IsMatch(r.Key ?? string.Empty)) return "Schlüssel: nur Kleinbuchstaben, Ziffern, Punkt, Binde- oder Unterstrich.";
            if (r.RolloutPercent is < 0 or > 100) return "Rollout muss zwischen 0 und 100 % liegen.";
            if (FeatureFlagEvaluator.SplitList(r.UserIds ?? string.Empty).Any(v => !int.TryParse(v, out _))) return "Nutzer-IDs bitte als Zahlen, durch Komma getrennt.";
            return null;
        }

        private static void Apply(FeatureFlag flag, FeatureFlagRequest r)
        {
            flag.Key = r.Key.Trim();
            flag.Description = (r.Description ?? string.Empty).Trim();
            flag.Enabled = r.Enabled;
            flag.RolloutPercent = r.RolloutPercent;
            flag.PlanKeys = string.Join(',', FeatureFlagEvaluator.SplitList(r.PlanKeys ?? string.Empty));
            flag.UserIds = string.Join(',', FeatureFlagEvaluator.SplitList(r.UserIds ?? string.Empty));
            flag.UpdatedAt = DateTime.UtcNow;
        }

        private static string Describe(FeatureFlag f) =>
            $"{(f.Enabled ? "an" : "aus")}, {f.RolloutPercent} %, Tarife [{f.PlanKeys}], Nutzer [{f.UserIds}]";
    }

    public class AnnouncementRequest
    {
        public string Title { get; set; } = string.Empty;
        public string? Body { get; set; }
        public string Level { get; set; } = AnnouncementLevel.Info;
        public bool IsPublished { get; set; }
        public DateTime? StartsAt { get; set; }
        public DateTime? EndsAt { get; set; }
        public string? PlanKeys { get; set; }
    }

    /// <summary>Ankündigungen für die App. Die App liest sie über GET /api/Announcements/Active.</summary>
    [ApiController]
    [Route("api/Admin/Announcements")]
    [Authorize(Policy = AdminPolicy.Name)]
    public class AdminAnnouncementsController(AppDbContext db, AdminAuditService audit) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> List(CancellationToken ct) =>
            Ok(await db.Announcements.AsNoTracking().OrderByDescending(a => a.CreatedAt).ToListAsync(ct));

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] AnnouncementRequest request, CancellationToken ct)
        {
            var error = Validate(request);
            if (error != null) return BadRequest(new { detail = error });
            var item = new Announcement { CreatedAt = DateTime.UtcNow };
            Apply(item, request);
            db.Announcements.Add(item);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("announcement.create", $"announcement:{item.Id}", item.Title);
            return Ok(item);
        }

        [HttpPut("{id:int}")]
        public async Task<IActionResult> Update(int id, [FromBody] AnnouncementRequest request, CancellationToken ct)
        {
            var item = await db.Announcements.FirstOrDefaultAsync(a => a.Id == id, ct);
            if (item == null) return NotFound();
            var error = Validate(request);
            if (error != null) return BadRequest(new { detail = error });
            Apply(item, request);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("announcement.update", $"announcement:{item.Id}", $"{item.Title} ({(item.IsPublished ? "veröffentlicht" : "Entwurf")})");
            return Ok(item);
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Delete(int id, CancellationToken ct)
        {
            var item = await db.Announcements.FirstOrDefaultAsync(a => a.Id == id, ct);
            if (item == null) return NotFound();
            db.Announcements.Remove(item);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("announcement.delete", $"announcement:{id}", item.Title);
            return NoContent();
        }

        private static string? Validate(AnnouncementRequest r)
        {
            if (string.IsNullOrWhiteSpace(r.Title) || r.Title.Length > 200) return "Bitte einen Titel mit höchstens 200 Zeichen angeben.";
            if ((r.Body ?? string.Empty).Length > 5000) return "Der Text ist zu lang (höchstens 5000 Zeichen).";
            if (!AnnouncementLevel.All.Contains(r.Level)) return "Unbekannte Art.";
            if (r.StartsAt.HasValue && r.EndsAt.HasValue && r.EndsAt < r.StartsAt) return "Das Ende liegt vor dem Beginn.";
            return null;
        }

        private static void Apply(Announcement a, AnnouncementRequest r)
        {
            a.Title = r.Title.Trim();
            a.Body = (r.Body ?? string.Empty).Trim();
            a.Level = r.Level;
            a.IsPublished = r.IsPublished;
            a.StartsAt = r.StartsAt.HasValue ? AdminUsersController.ToUtc(r.StartsAt.Value) : null;
            a.EndsAt = r.EndsAt.HasValue ? AdminUsersController.ToUtc(r.EndsAt.Value) : null;
            a.PlanKeys = string.Join(',', FeatureFlagEvaluator.SplitList(r.PlanKeys ?? string.Empty));
            a.UpdatedAt = DateTime.UtcNow;
        }
    }

    /// <summary>KI-Nutzung und geschätzte Kosten.</summary>
    [ApiController]
    [Route("api/Admin/AiUsage")]
    [Authorize(Policy = AdminPolicy.Name)]
    public class AdminAiUsageController(AppDbContext db, SystemSettingsService settings, AdminUserQuery userQuery) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> Get([FromQuery] int days = 30, CancellationToken ct = default)
        {
            days = Math.Clamp(days, 1, 365);
            var start = DateTime.UtcNow.Date.AddDays(-(days - 1));
            var events = await db.AiUsageEvents.AsNoTracking().Where(e => e.CreatedAt >= start).ToListAsync(ct);
            var cost = await settings.GetDecimalAsync(SystemSettingsService.AiCostPerRequestCents);
            var users = (await userQuery.LoadAsync(ct: ct)).ToDictionary(u => u.Id);

            var daily = Enumerable.Range(0, days).Select(offset =>
            {
                var day = start.AddDays(offset);
                var list = events.Where(e => e.CreatedAt.Date == day).ToList();
                return new
                {
                    date = day.ToString("yyyy-MM-dd"),
                    requests = list.Count,
                    failures = list.Count(e => !e.Success),
                    inspection = list.Count(e => e.Kind == "inspection"),
                    tree = list.Count(e => e.Kind == "tree")
                };
            }).ToList();

            var topUsers = events.GroupBy(e => e.UserId)
                .Select(g =>
                {
                    users.TryGetValue(g.Key, out var u);
                    return new
                    {
                        userId = g.Key,
                        username = u?.Username ?? $"#{g.Key}",
                        planName = u?.PlanName ?? "–",
                        requests = g.Count(),
                        failures = g.Count(e => !e.Success),
                        thisMonth = u?.AiRequestsThisMonth ?? 0,
                        monthlyLimit = u?.Limits.MaxAiRequestsPerMonth,
                        estimatedCostCents = Math.Round(g.Count() * cost, 2)
                    };
                })
                .OrderByDescending(x => x.requests).Take(25).ToList();

            return Ok(new
            {
                days,
                costPerRequestCents = cost,
                totals = new
                {
                    requests = events.Count,
                    failures = events.Count(e => !e.Success),
                    successRate = events.Count == 0 ? 1 : Math.Round(events.Count(e => e.Success) / (double)events.Count, 4),
                    avgDurationMs = events.Count == 0 ? 0 : (int)events.Average(e => e.DurationMs),
                    images = events.Sum(e => e.ImageCount),
                    uniqueUsers = events.Select(e => e.UserId).Distinct().Count(),
                    estimatedCostCents = Math.Round(events.Count * cost, 2)
                },
                byKind = events.GroupBy(e => e.Kind).Select(g => new { kind = g.Key, requests = g.Count() }),
                daily,
                topUsers
            });
        }
    }
}
