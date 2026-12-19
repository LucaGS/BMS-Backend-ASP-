using DotNet8.WebApi.Data;
using DotNet8.WebApi.Entities.Admin;
using DotNet8.WebApi.Services;
using DotNet8.WebApi.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DotNet8.WebApi.Controllers
{
    /// <summary>
    /// Was das Admin-Dashboard für die App freigibt: Tarif, Grenzen, Feature-Schalter
    /// und aktive Ankündigungen des angemeldeten Nutzers.
    /// </summary>
    [Authorize]
    [ApiController]
    [Route("api")]
    public class AppAccountController(AppDbContext db, ICurrentUserService currentUser, PlanResolver planResolver) : ControllerBase
    {
        [HttpGet("Features")]
        public async Task<IActionResult> Features(CancellationToken ct)
        {
            if (!currentUser.TryGetUserId(out var userId)) return Unauthorized();
            var subscription = await db.UserSubscriptions.AsNoTracking()
                .FirstOrDefaultAsync(s => s.UserId == userId && s.Status != SubscriptionStatus.Canceled, ct);
            var plan = subscription != null
                ? await db.Plans.AsNoTracking().FirstOrDefaultAsync(p => p.Id == subscription.PlanId, ct)
                : await planResolver.DefaultPlanAsync();
            var planKey = plan?.Key ?? string.Empty;
            var flags = await db.FeatureFlags.AsNoTracking().Where(f => f.Enabled).ToListAsync(ct);

            return Ok(new
            {
                plan = plan == null ? null : new { plan.Key, plan.Name },
                subscriptionStatus = subscription?.Status,
                trialEndsAt = subscription?.TrialEndsAt,
                limits = PlanResolver.Limits(plan, subscription),
                planFeatures = FeatureFlagEvaluator.SplitList(plan?.Features ?? string.Empty),
                flags = flags.Where(f => FeatureFlagEvaluator.IsEnabledFor(f, userId, planKey)).Select(f => f.Key).OrderBy(k => k)
            });
        }

        [HttpGet("Announcements/Active")]
        public async Task<IActionResult> ActiveAnnouncements(CancellationToken ct)
        {
            if (!currentUser.TryGetUserId(out var userId)) return Unauthorized();
            var now = DateTime.UtcNow;
            var planKey = await planResolver.PlanKeyForUserAsync(userId);
            var items = await db.Announcements.AsNoTracking()
                .Where(a => a.IsPublished && (a.StartsAt == null || a.StartsAt <= now) && (a.EndsAt == null || a.EndsAt > now))
                .OrderByDescending(a => a.StartsAt ?? a.CreatedAt)
                .ToListAsync(ct);
            return Ok(items
                .Where(a => a.PlanKeys.Length == 0 || FeatureFlagEvaluator.SplitList(a.PlanKeys).Contains(planKey))
                .Select(a => new { a.Id, a.Title, a.Body, a.Level, publishedAt = a.StartsAt ?? a.CreatedAt }));
        }
    }
}
