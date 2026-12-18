using Microsoft.EntityFrameworkCore;

namespace DotNet8.WebApi.Entities
{
    /// <summary>
    /// Lesezugang per Link fuer eine Gruenflaeche (z. B. fuer den Kunden).
    /// Wer den Token kennt, sieht ohne Login nur die Baeume und Kontrollen dieser einen Gruenflaeche.
    /// </summary>
    [Index(nameof(Token), IsUnique = true)]
    [Index(nameof(GreenAreaId))]
    public class GreenAreaShareLink
    {
        public int Id { get; set; }
        public int GreenAreaId { get; set; }
        public int UserId { get; set; }
        public string Token { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime? ExpiresAt { get; set; }
        public DateTime? RevokedAt { get; set; }
        public DateTime? LastAccessedAt { get; set; }
        public int AccessCount { get; set; }

        public bool IsActive(DateTime nowUtc) =>
            RevokedAt == null && (ExpiresAt == null || ExpiresAt > nowUtc);
    }
}
