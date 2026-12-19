using DotNet8.WebApi.Data;
using DotNet8.WebApi.Extensions;
using DotNet8.WebApi.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DotNet8.WebApi.Controllers.Admin
{
    /// <summary>Wer ist angemeldet? Das Dashboard prüft damit nach dem Login die Admin-Rolle.</summary>
    [ApiController]
    [Route("api/Admin")]
    [Authorize(Policy = AdminPolicy.Name)]
    public class AdminMeController(AppDbContext db) : ControllerBase
    {
        [HttpGet("Me")]
        public async Task<IActionResult> Me(CancellationToken ct)
        {
            var userId = User.GetUserId();
            var user = await db.Users.AsNoTracking().FirstAsync(u => u.Id == userId, ct);
            return Ok(new { user.Id, user.Username, user.Email, user.Role });
        }

        [HttpGet("AuditLog")]
        public async Task<IActionResult> AuditLog([FromQuery] int take = 200, [FromQuery] string? action = null, CancellationToken ct = default)
        {
            var query = db.AdminAuditLogs.AsNoTracking();
            if (!string.IsNullOrWhiteSpace(action)) query = query.Where(a => a.Action.StartsWith(action));
            return Ok(await query.OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id)
                .Take(Math.Clamp(take, 1, 1000)).ToListAsync(ct));
        }
    }

    /// <summary>Alle Kunden-Links aller Nutzer ansehen und widerrufen.</summary>
    [ApiController]
    [Route("api/Admin/ShareLinks")]
    [Authorize(Policy = AdminPolicy.Name)]
    public class AdminShareLinksController(AppDbContext db, AdminAuditService audit) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> List([FromQuery] bool includeInactive = false, CancellationToken ct = default)
        {
            var now = DateTime.UtcNow;
            var query = db.GreenAreaShareLinks.AsNoTracking();
            if (!includeInactive) query = query.Where(l => l.RevokedAt == null && (l.ExpiresAt == null || l.ExpiresAt > now));
            var links = await (from l in query
                               join u in db.Users.AsNoTracking() on l.UserId equals u.Id into users
                               from u in users.DefaultIfEmpty()
                               join g in db.GreenAreas.AsNoTracking() on l.GreenAreaId equals g.Id into areas
                               from g in areas.DefaultIfEmpty()
                               orderby l.CreatedAt descending
                               select new
                               {
                                   l.Id,
                                   l.UserId,
                                   username = u != null ? u.Username : "",
                                   l.GreenAreaId,
                                   greenAreaName = g != null ? g.Name : "",
                                   l.CreatedAt,
                                   l.ExpiresAt,
                                   l.RevokedAt,
                                   l.LastAccessedAt,
                                   l.AccessCount
                               }).Take(1000).ToListAsync(ct);
            // Den Token selbst gibt das Dashboard bewusst nicht aus.
            return Ok(links.Select(l => new
            {
                l.Id, l.UserId, l.username, l.GreenAreaId, l.greenAreaName, l.CreatedAt, l.ExpiresAt, l.RevokedAt, l.LastAccessedAt, l.AccessCount,
                status = l.RevokedAt != null ? "revoked" : l.ExpiresAt != null && l.ExpiresAt <= now ? "expired" : "active"
            }));
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Revoke(int id, CancellationToken ct)
        {
            var link = await db.GreenAreaShareLinks.FirstOrDefaultAsync(l => l.Id == id, ct);
            if (link == null) return NotFound();
            if (link.RevokedAt == null)
            {
                link.RevokedAt = DateTime.UtcNow;
                await db.SaveChangesAsync(ct);
                await audit.LogAsync("sharelink.revoke", $"sharelink:{id}", $"Grünfläche {link.GreenAreaId}, Nutzer {link.UserId}");
            }
            return NoContent();
        }
    }
}
