using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using DotNet8.WebApi.Data;
using DotNet8.WebApi.Entities.Admin;
using DotNet8.WebApi.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace DotNet8.WebApi.Controllers.Admin
{
    public class PlanRequest
    {
        public string Key { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
        public int PriceMonthlyCents { get; set; }
        public int PriceYearlyCents { get; set; }
        public string? Currency { get; set; }
        public int? MaxTrees { get; set; }
        public int? MaxGreenAreas { get; set; }
        public int? MaxAiRequestsPerMonth { get; set; }
        public int? MaxStorageMb { get; set; }
        public int? MaxShareLinks { get; set; }
        public string? Features { get; set; }
        public bool IsActive { get; set; } = true;
        public bool IsDefault { get; set; }
        public int SortOrder { get; set; }
    }

    /// <summary>Tarife mit Preisen, Grenzen und enthaltenen Funktionen.</summary>
    [ApiController]
    [Route("api/Admin/Plans")]
    [Authorize(Policy = AdminPolicy.Name)]
    public partial class AdminPlansController(AppDbContext db, AdminAuditService audit) : ControllerBase
    {
        [GeneratedRegex("^[a-z0-9][a-z0-9_.-]{0,39}$")]
        internal static partial Regex KeyPattern();

        [HttpGet]
        public async Task<IActionResult> List(CancellationToken ct)
        {
            var plans = await db.Plans.AsNoTracking().OrderBy(p => p.SortOrder).ThenBy(p => p.Id).ToListAsync(ct);
            var subscriptions = await db.UserSubscriptions.AsNoTracking().ToListAsync(ct);
            return Ok(plans.Select(p =>
            {
                var subs = subscriptions.Where(s => s.PlanId == p.Id).ToList();
                return new
                {
                    plan = p,
                    subscribers = subs.Count(s => s.Status != SubscriptionStatus.Canceled),
                    mrrCents = subs.Sum(s => PlanResolver.MonthlyRevenueCents(p, s))
                };
            }));
        }

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] PlanRequest request, CancellationToken ct)
        {
            var error = Validate(request);
            if (error != null) return BadRequest(new { detail = error });
            if (await db.Plans.AnyAsync(p => p.Key == request.Key, ct)) return Conflict(new { detail = "Diesen Schlüssel gibt es schon." });
            var plan = new Plan();
            Apply(plan, request);
            db.Plans.Add(plan);
            await EnsureSingleDefault(plan, ct);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("plan.create", $"plan:{plan.Key}", Describe(plan));
            return Ok(plan);
        }

        [HttpPut("{id:int}")]
        public async Task<IActionResult> Update(int id, [FromBody] PlanRequest request, CancellationToken ct)
        {
            var plan = await db.Plans.FirstOrDefaultAsync(p => p.Id == id, ct);
            if (plan == null) return NotFound();
            var error = Validate(request);
            if (error != null) return BadRequest(new { detail = error });
            if (await db.Plans.AnyAsync(p => p.Key == request.Key && p.Id != id, ct)) return Conflict(new { detail = "Diesen Schlüssel gibt es schon." });
            Apply(plan, request);
            await EnsureSingleDefault(plan, ct);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("plan.update", $"plan:{plan.Key}", Describe(plan));
            return Ok(plan);
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Delete(int id, CancellationToken ct)
        {
            var plan = await db.Plans.FirstOrDefaultAsync(p => p.Id == id, ct);
            if (plan == null) return NotFound();
            if (await db.UserSubscriptions.AnyAsync(s => s.PlanId == id, ct))
            {
                return Conflict(new { detail = "Der Tarif hat noch Abos. Deaktiviere ihn stattdessen." });
            }
            if (plan.IsDefault) return Conflict(new { detail = "Der Standardtarif kann nicht gelöscht werden." });
            db.Plans.Remove(plan);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("plan.delete", $"plan:{plan.Key}");
            return NoContent();
        }

        private async Task EnsureSingleDefault(Plan plan, CancellationToken ct)
        {
            if (!plan.IsDefault) return;
            var others = await db.Plans.Where(p => p.IsDefault && p.Id != plan.Id).ToListAsync(ct);
            others.ForEach(p => p.IsDefault = false);
        }

        private static string? Validate(PlanRequest r)
        {
            if (!KeyPattern().IsMatch(r.Key ?? string.Empty)) return "Schlüssel: nur Kleinbuchstaben, Ziffern, Punkt, Binde- oder Unterstrich.";
            if (string.IsNullOrWhiteSpace(r.Name)) return "Bitte einen Namen angeben.";
            if (r.PriceMonthlyCents < 0 || r.PriceYearlyCents < 0) return "Preise dürfen nicht negativ sein.";
            if (new[] { r.MaxTrees, r.MaxGreenAreas, r.MaxAiRequestsPerMonth, r.MaxStorageMb, r.MaxShareLinks }.Any(v => v is < 0))
                return "Grenzen dürfen nicht negativ sein.";
            return null;
        }

        private static void Apply(Plan plan, PlanRequest r)
        {
            plan.Key = r.Key.Trim();
            plan.Name = r.Name.Trim();
            plan.Description = (r.Description ?? string.Empty).Trim();
            plan.PriceMonthlyCents = r.PriceMonthlyCents;
            plan.PriceYearlyCents = r.PriceYearlyCents;
            plan.Currency = string.IsNullOrWhiteSpace(r.Currency) ? "EUR" : r.Currency.Trim().ToUpperInvariant();
            plan.MaxTrees = r.MaxTrees;
            plan.MaxGreenAreas = r.MaxGreenAreas;
            plan.MaxAiRequestsPerMonth = r.MaxAiRequestsPerMonth;
            plan.MaxStorageMb = r.MaxStorageMb;
            plan.MaxShareLinks = r.MaxShareLinks;
            plan.Features = string.Join(',', FeatureFlagEvaluator.SplitList(r.Features ?? string.Empty));
            plan.IsActive = r.IsActive;
            plan.IsDefault = r.IsDefault;
            plan.SortOrder = r.SortOrder;
        }

        private static string Describe(Plan p) =>
            $"{p.Name}: {p.PriceMonthlyCents / 100m:0.00} {p.Currency}/Monat, {p.PriceYearlyCents / 100m:0.00} {p.Currency}/Jahr";
    }

    public class InvoiceRequest
    {
        public int UserId { get; set; }
        public int? PlanId { get; set; }
        public string? Description { get; set; }
        public DateTime PeriodStart { get; set; }
        public DateTime PeriodEnd { get; set; }
        public int AmountCents { get; set; }
        public decimal? TaxRatePercent { get; set; }
        public string? Status { get; set; }
        public DateTime? DueAt { get; set; }
    }

    public class InvoiceStatusRequest
    {
        public string Status { get; set; } = string.Empty;
    }

    public class GenerateInvoicesRequest
    {
        public int Year { get; set; }
        public int Month { get; set; }
    }

    /// <summary>
    /// Rechnungen als Datensätze (ohne Zahlungsanbieter). Monatliche Rechnungen lassen sich
    /// aus den laufenden Abos erzeugen; der Versand bleibt vorerst manuell.
    /// </summary>
    [ApiController]
    [Route("api/Admin/Invoices")]
    [Authorize(Policy = AdminPolicy.Name)]
    public class AdminInvoicesController(AppDbContext db, AdminAuditService audit, SystemSettingsService settings) : ControllerBase
    {
        [HttpGet]
        public async Task<IActionResult> List([FromQuery] string? status, [FromQuery] int? userId, CancellationToken ct)
        {
            var query = db.Invoices.AsNoTracking();
            if (!string.IsNullOrWhiteSpace(status)) query = query.Where(i => i.Status == status);
            if (userId.HasValue) query = query.Where(i => i.UserId == userId);
            var invoices = await query.OrderByDescending(i => i.IssuedAt).ThenByDescending(i => i.Id).Take(500).ToListAsync(ct);
            var userIds = invoices.Select(i => i.UserId).Distinct().ToList();
            var users = await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => new { u.Username, u.Email }, ct);
            var now = DateTime.UtcNow;
            var all = await db.Invoices.AsNoTracking().Select(i => new { i.Status, i.AmountCents, i.TaxRatePercent, i.PaidAt, i.DueAt }).ToListAsync(ct);

            return Ok(new
            {
                summary = new
                {
                    openCents = all.Where(i => i.Status == InvoiceStatus.Open).Sum(i => (long)i.AmountCents),
                    overdueCents = all.Where(i => i.Status == InvoiceStatus.Open && i.DueAt < now).Sum(i => (long)i.AmountCents),
                    paidThisMonthCents = all.Where(i => i.Status == InvoiceStatus.Paid && i.PaidAt?.Year == now.Year && i.PaidAt?.Month == now.Month)
                        .Sum(i => (long)i.AmountCents),
                    paidTotalCents = all.Where(i => i.Status == InvoiceStatus.Paid).Sum(i => (long)i.AmountCents),
                    drafts = all.Count(i => i.Status == InvoiceStatus.Draft)
                },
                invoices = invoices.Select(i => new
                {
                    invoice = i,
                    username = users.GetValueOrDefault(i.UserId)?.Username ?? $"#{i.UserId}",
                    email = users.GetValueOrDefault(i.UserId)?.Email ?? string.Empty,
                    grossCents = Gross(i)
                })
            });
        }

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] InvoiceRequest request, CancellationToken ct)
        {
            if (!await db.Users.AnyAsync(u => u.Id == request.UserId, ct)) return BadRequest(new { detail = "Nutzer nicht gefunden." });
            if (request.AmountCents < 0) return BadRequest(new { detail = "Betrag darf nicht negativ sein." });
            if (request.PeriodEnd < request.PeriodStart) return BadRequest(new { detail = "Zeitraum: Ende liegt vor dem Beginn." });
            var status = request.Status ?? InvoiceStatus.Draft;
            if (!InvoiceStatus.All.Contains(status)) return BadRequest(new { detail = "Unbekannter Status." });

            var invoice = new Invoice
            {
                UserId = request.UserId,
                PlanId = request.PlanId,
                Description = (request.Description ?? string.Empty).Trim(),
                PeriodStart = AdminUsersController.ToUtc(request.PeriodStart),
                PeriodEnd = AdminUsersController.ToUtc(request.PeriodEnd),
                AmountCents = request.AmountCents,
                TaxRatePercent = request.TaxRatePercent ?? await settings.GetDecimalAsync(SystemSettingsService.DefaultTaxRatePercent),
                Status = status,
                IssuedAt = DateTime.UtcNow,
                DueAt = request.DueAt.HasValue ? AdminUsersController.ToUtc(request.DueAt.Value) : DateTime.UtcNow.AddDays(14),
                PaidAt = status == InvoiceStatus.Paid ? DateTime.UtcNow : null,
                Number = await NextNumberAsync(ct)
            };
            db.Invoices.Add(invoice);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("invoice.create", $"invoice:{invoice.Number}", $"user:{invoice.UserId}, {invoice.AmountCents / 100m:0.00} {invoice.Currency}");
            return Ok(invoice);
        }

        [HttpPut("{id:int}/Status")]
        public async Task<IActionResult> SetStatus(int id, [FromBody] InvoiceStatusRequest request, CancellationToken ct)
        {
            var invoice = await db.Invoices.FirstOrDefaultAsync(i => i.Id == id, ct);
            if (invoice == null) return NotFound();
            if (!InvoiceStatus.All.Contains(request.Status)) return BadRequest(new { detail = "Unbekannter Status." });
            invoice.Status = request.Status;
            invoice.PaidAt = request.Status == InvoiceStatus.Paid ? invoice.PaidAt ?? DateTime.UtcNow : null;
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("invoice.status", $"invoice:{invoice.Number}", request.Status);
            return Ok(invoice);
        }

        [HttpDelete("{id:int}")]
        public async Task<IActionResult> Delete(int id, CancellationToken ct)
        {
            var invoice = await db.Invoices.FirstOrDefaultAsync(i => i.Id == id, ct);
            if (invoice == null) return NotFound();
            if (invoice.Status != InvoiceStatus.Draft)
            {
                return Conflict(new { detail = "Nur Entwürfe können gelöscht werden. Andere Rechnungen bitte stornieren." });
            }
            db.Invoices.Remove(invoice);
            await db.SaveChangesAsync(ct);
            await audit.LogAsync("invoice.delete", $"invoice:{invoice.Number}");
            return NoContent();
        }

        /// <summary>Erzeugt Entwürfe für alle zahlenden Abos eines Monats (Jahresabos im Startmonat).</summary>
        [HttpPost("Generate")]
        public async Task<IActionResult> Generate([FromBody] GenerateInvoicesRequest request, CancellationToken ct)
        {
            if (request.Month is < 1 or > 12 || request.Year is < 2020 or > 2100) return BadRequest(new { detail = "Ungültiger Monat." });
            var periodStart = new DateTime(request.Year, request.Month, 1, 0, 0, 0, DateTimeKind.Utc);
            var periodEnd = periodStart.AddMonths(1).AddTicks(-1);
            var taxRate = await settings.GetDecimalAsync(SystemSettingsService.DefaultTaxRatePercent);

            var subscriptions = await db.UserSubscriptions.AsNoTracking()
                .Where(s => (s.Status == SubscriptionStatus.Active || s.Status == SubscriptionStatus.PastDue) && s.StartedAt <= periodEnd)
                .ToListAsync(ct);
            var plans = await db.Plans.AsNoTracking().ToDictionaryAsync(p => p.Id, ct);
            var created = new List<Invoice>();
            var skipped = 0;

            foreach (var sub in subscriptions)
            {
                if (!plans.TryGetValue(sub.PlanId, out var plan)) continue;
                var yearly = sub.BillingInterval == BillingInterval.Yearly;
                if (yearly && sub.StartedAt.Month != request.Month) continue;
                var price = yearly ? plan.PriceYearlyCents : plan.PriceMonthlyCents;
                var amount = (int)Math.Round(price * (100 - Math.Clamp(sub.DiscountPercent, 0, 100)) / 100m);
                if (amount <= 0) continue;

                var start = periodStart;
                var end = yearly ? periodStart.AddYears(1).AddTicks(-1) : periodEnd;
                if (await db.Invoices.AnyAsync(i => i.UserId == sub.UserId && i.PeriodStart == start && i.Status != InvoiceStatus.Void, ct))
                {
                    skipped++;
                    continue;
                }

                var invoice = new Invoice
                {
                    UserId = sub.UserId,
                    PlanId = plan.Id,
                    Description = $"BMS {plan.Name} ({(yearly ? "jährlich" : "monatlich")}) {start:MM/yyyy}",
                    PeriodStart = start,
                    PeriodEnd = end,
                    AmountCents = amount,
                    Currency = plan.Currency,
                    TaxRatePercent = taxRate,
                    Status = InvoiceStatus.Draft,
                    IssuedAt = DateTime.UtcNow,
                    DueAt = DateTime.UtcNow.AddDays(14),
                    Number = await NextNumberAsync(ct, created.Count)
                };
                db.Invoices.Add(invoice);
                created.Add(invoice);
            }

            await db.SaveChangesAsync(ct);
            await audit.LogAsync("invoice.generate", $"{request.Year}-{request.Month:00}", $"{created.Count} erzeugt, {skipped} schon vorhanden");
            return Ok(new { created = created.Count, skipped });
        }

        [HttpGet("Export")]
        public async Task<IActionResult> Export(CancellationToken ct)
        {
            var invoices = await db.Invoices.AsNoTracking().OrderBy(i => i.IssuedAt).ToListAsync(ct);
            var users = await db.Users.AsNoTracking().ToDictionaryAsync(u => u.Id, u => u.Username, ct);
            var de = CultureInfo.GetCultureInfo("de-DE");
            var csv = new StringBuilder();
            csv.AppendLine("Nummer;Nutzer;Beschreibung;Zeitraum von;Zeitraum bis;Netto;USt %;Brutto;Währung;Status;Ausgestellt;Fällig;Bezahlt");
            foreach (var i in invoices)
            {
                csv.AppendLine(string.Join(';',
                    i.Number, AdminUsersController.Csv(users.GetValueOrDefault(i.UserId) ?? $"#{i.UserId}"),
                    AdminUsersController.Csv(i.Description),
                    i.PeriodStart.ToString("yyyy-MM-dd"), i.PeriodEnd.ToString("yyyy-MM-dd"),
                    (i.AmountCents / 100m).ToString("0.00", de), i.TaxRatePercent.ToString("0.##", de),
                    (Gross(i) / 100m).ToString("0.00", de), i.Currency, i.Status,
                    i.IssuedAt.ToString("yyyy-MM-dd"), i.DueAt?.ToString("yyyy-MM-dd") ?? "", i.PaidAt?.ToString("yyyy-MM-dd") ?? ""));
            }
            await audit.LogAsync("invoices.export", "invoices", $"{invoices.Count} Rechnungen");
            return File(Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(csv.ToString())).ToArray(),
                "text/csv; charset=utf-8", $"bms-rechnungen-{DateTime.UtcNow:yyyy-MM-dd}.csv");
        }

        private static long Gross(Invoice i) => (long)Math.Round(i.AmountCents * (1 + i.TaxRatePercent / 100m));

        /// <summary>Fortlaufende Nummer je Jahr, z. B. BMS-2026-0007.</summary>
        private async Task<string> NextNumberAsync(CancellationToken ct, int pendingOffset = 0)
        {
            var prefix = (await settings.GetStringAsync(SystemSettingsService.InvoicePrefix)).Trim();
            if (prefix.Length == 0) prefix = "BMS";
            var yearPrefix = $"{prefix}-{DateTime.UtcNow.Year}-";
            var numbers = await db.Invoices.AsNoTracking().Where(i => i.Number.StartsWith(yearPrefix)).Select(i => i.Number).ToListAsync(ct);
            var max = numbers.Select(n => int.TryParse(n[yearPrefix.Length..], out var v) ? v : 0).DefaultIfEmpty(0).Max();
            return $"{yearPrefix}{max + 1 + pendingOffset:0000}";
        }
    }
}
