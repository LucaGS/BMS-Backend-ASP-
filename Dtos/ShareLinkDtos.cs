namespace DotNet8.WebApi.Dtos
{
    public class CreateShareLinkDto
    {
        public int GreenAreaId { get; set; }

        /// <summary>Gueltigkeit in Tagen. Leer oder 0 = unbefristet (bis zum Widerruf).</summary>
        public int? ExpiresInDays { get; set; }
    }

    public class ShareLinkDto
    {
        public int Id { get; set; }
        public int GreenAreaId { get; set; }
        public string Token { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime? ExpiresAt { get; set; }
        public DateTime? LastAccessedAt { get; set; }
        public int AccessCount { get; set; }
        public bool IsExpired { get; set; }
    }

    /// <summary>Was der Kunde ueber den Link sieht. Enthaelt bewusst keine internen IDs ausser Baum- und Bild-IDs.</summary>
    public class PublicGreenAreaDto
    {
        public string Name { get; set; } = string.Empty;
        public double Latitude { get; set; }
        public double Longitude { get; set; }
        public DateTime GeneratedAt { get; set; }
        public DateTime? ExpiresAt { get; set; }
        public List<PublicTreeDto> Trees { get; set; } = new();
    }

    public class PublicTreeDto
    {
        public int Id { get; set; }
        public int Number { get; set; }
        public string Species { get; set; } = string.Empty;
        public double Latitude { get; set; }
        public double Longitude { get; set; }
        public double TreeSizeMeters { get; set; }
        public double CrownDiameterMeters { get; set; }
        public int NumberOfTrunks { get; set; }
        public double TrunkDiameter1 { get; set; }

        /// <summary>Naechster Kontrolltermin, null wenn noch nie kontrolliert.</summary>
        public DateTime? NextInspection { get; set; }
        public List<int> ImageIds { get; set; } = new();

        /// <summary>Kontrollen, neueste zuerst.</summary>
        public List<PublicInspectionDto> Inspections { get; set; } = new();
    }

    public class PublicInspectionDto
    {
        public DateTime PerformedAt { get; set; }
        public bool IsSafeForTraffic { get; set; }
        public string Vitality { get; set; } = string.Empty;
        public string DevelopmentalStage { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public string MeasureDeadline { get; set; } = string.Empty;
        public int NewInspectionIntervall { get; set; }
        public List<PublicMeasureDto> Measures { get; set; } = new();
        public List<PublicFindingDto> Findings { get; set; } = new();
    }

    public class PublicMeasureDto
    {
        public string Name { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
    }

    public class PublicFindingDto
    {
        /// <summary>crown, trunk oder stemBase</summary>
        public string Section { get; set; } = string.Empty;

        /// <summary>Merkmal in camelCase, wie im Kontrollformular (z. B. deadwood).</summary>
        public string Key { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
    }
}
