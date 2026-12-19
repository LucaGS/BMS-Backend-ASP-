using Microsoft.EntityFrameworkCore;

namespace DotNet8.WebApi.Entities.Admin
{
    /// <summary>Tarif, z. B. Free, Pro, Business. Preise in Cent.</summary>
    [Index(nameof(Key), IsUnique = true)]
    public class Plan
    {
        public int Id { get; set; }
        /// <summary>Technischer Schlüssel, z. B. "free", "pro".</summary>
        public string Key { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public int PriceMonthlyCents { get; set; }
        public int PriceYearlyCents { get; set; }
        public string Currency { get; set; } = "EUR";
        /// <summary>Grenzen des Tarifs; null = unbegrenzt.</summary>
        public int? MaxTrees { get; set; }
        public int? MaxGreenAreas { get; set; }
        public int? MaxAiRequestsPerMonth { get; set; }
        public int? MaxStorageMb { get; set; }
        public int? MaxShareLinks { get; set; }
        /// <summary>Kommagetrennte Liste von Feature-Schlüsseln, die der Tarif enthält.</summary>
        public string Features { get; set; } = string.Empty;
        public bool IsActive { get; set; } = true;
        public bool IsDefault { get; set; }
        public int SortOrder { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    public static class SubscriptionStatus
    {
        public const string Trialing = "trialing";
        public const string Active = "active";
        public const string PastDue = "past_due";
        public const string Canceled = "canceled";
        public static readonly string[] All = { Trialing, Active, PastDue, Canceled };
    }

    public static class BillingInterval
    {
        public const string Monthly = "monthly";
        public const string Yearly = "yearly";
        public static readonly string[] All = { Monthly, Yearly };
    }

    /// <summary>Abo eines Nutzers. Höchstens eines je Nutzer.</summary>
    [Index(nameof(UserId), IsUnique = true)]
    public class UserSubscription
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public int PlanId { get; set; }
        public string Status { get; set; } = SubscriptionStatus.Active;
        public string BillingInterval { get; set; } = Admin.BillingInterval.Monthly;
        public DateTime StartedAt { get; set; } = DateTime.UtcNow;
        public DateTime? TrialEndsAt { get; set; }
        public DateTime? CurrentPeriodEnd { get; set; }
        public DateTime? CanceledAt { get; set; }
        /// <summary>Rabatt in Prozent (0–100) auf den Tarifpreis.</summary>
        public int DiscountPercent { get; set; }
        /// <summary>Abweichende Grenzen für genau diesen Nutzer; null = Tarifwert.</summary>
        public int? MaxTreesOverride { get; set; }
        public int? MaxGreenAreasOverride { get; set; }
        public int? MaxAiRequestsPerMonthOverride { get; set; }
        public int? MaxStorageMbOverride { get; set; }
        public string Notes { get; set; } = string.Empty;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    public static class InvoiceStatus
    {
        public const string Draft = "draft";
        public const string Open = "open";
        public const string Paid = "paid";
        public const string Void = "void";
        public static readonly string[] All = { Draft, Open, Paid, Void };
    }

    [Index(nameof(Number), IsUnique = true)]
    [Index(nameof(UserId))]
    public class Invoice
    {
        public int Id { get; set; }
        /// <summary>Rechnungsnummer, z. B. "BMS-2026-0001".</summary>
        public string Number { get; set; } = string.Empty;
        public int UserId { get; set; }
        public int? PlanId { get; set; }
        public string Description { get; set; } = string.Empty;
        public DateTime PeriodStart { get; set; }
        public DateTime PeriodEnd { get; set; }
        /// <summary>Nettobetrag in Cent.</summary>
        public int AmountCents { get; set; }
        /// <summary>Steuersatz in Prozent, z. B. 19.</summary>
        public decimal TaxRatePercent { get; set; } = 19m;
        public string Currency { get; set; } = "EUR";
        public string Status { get; set; } = InvoiceStatus.Draft;
        public DateTime IssuedAt { get; set; } = DateTime.UtcNow;
        public DateTime? DueAt { get; set; }
        public DateTime? PaidAt { get; set; }
    }

    /// <summary>
    /// Feature-Schalter. Ein Nutzer bekommt das Feature, wenn es eingeschaltet ist und
    /// er in der Nutzerliste steht, sein Tarif in der Tarifliste steht oder er in den
    /// Rollout-Prozenten liegt. Leere Listen und 100 % = alle.
    /// </summary>
    [Index(nameof(Key), IsUnique = true)]
    public class FeatureFlag
    {
        public int Id { get; set; }
        public string Key { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public bool Enabled { get; set; }
        public int RolloutPercent { get; set; } = 100;
        /// <summary>Kommagetrennte Tarif-Schlüssel, leer = alle Tarife.</summary>
        public string PlanKeys { get; set; } = string.Empty;
        /// <summary>Kommagetrennte Nutzer-IDs, die das Feature immer bekommen (wenn eingeschaltet).</summary>
        public string UserIds { get; set; } = string.Empty;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    public static class AnnouncementLevel
    {
        public const string Info = "info";
        public const string Feature = "feature";
        public const string Warning = "warning";
        public const string Maintenance = "maintenance";
        public static readonly string[] All = { Info, Feature, Warning, Maintenance };
    }

    /// <summary>Ankündigung für die App, z. B. neue Funktion oder Wartungsfenster.</summary>
    public class Announcement
    {
        public int Id { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Body { get; set; } = string.Empty;
        public string Level { get; set; } = AnnouncementLevel.Info;
        public bool IsPublished { get; set; }
        public DateTime? StartsAt { get; set; }
        public DateTime? EndsAt { get; set; }
        /// <summary>Kommagetrennte Tarif-Schlüssel, leer = alle.</summary>
        public string PlanKeys { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }

    /// <summary>Ein Aufruf der KI (Kontrolle oder Baum anlegen).</summary>
    [Index(nameof(CreatedAt))]
    [Index(nameof(UserId), nameof(CreatedAt))]
    public class AiUsageEvent
    {
        public long Id { get; set; }
        public int UserId { get; set; }
        /// <summary>"inspection" oder "tree".</summary>
        public string Kind { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public bool Success { get; set; }
        public int StatusCode { get; set; }
        public int ImageCount { get; set; }
        public int TranscriptLength { get; set; }
        public int DurationMs { get; set; }
    }

    /// <summary>Protokoll aller Admin-Aktionen: wer, wann, was.</summary>
    [Index(nameof(CreatedAt))]
    public class AdminAuditLog
    {
        public long Id { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        /// <summary>Wer die Aktion ausgeführt hat (null bei Systemaktionen).</summary>
        public int? AdminUserId { get; set; }
        public string AdminUsername { get; set; } = string.Empty;
        public string Action { get; set; } = string.Empty;
        public string Target { get; set; } = string.Empty;
        public string Details { get; set; } = string.Empty;
        public string IpAddress { get; set; } = string.Empty;
        public bool Success { get; set; } = true;
    }

    /// <summary>Einfache Einstellungen für das Admin-Dashboard (Schlüssel/Wert).</summary>
    public class SystemSetting
    {
        [System.ComponentModel.DataAnnotations.Key]
        public string Key { get; set; } = string.Empty;
        public string Value { get; set; } = string.Empty;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}
