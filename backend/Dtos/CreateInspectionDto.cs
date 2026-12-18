namespace DotNet8.WebApi.Dtos
{
    public class CreateInspectionDto
    {
        public bool IsSafeForTraffic { get; set; }
        public int TreeId { get; set; }
        public int NewInspectionIntervall { get; set; }
        public string DevelopmentalStage { get; set; } = string.Empty;
        public string Vitality { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public string MeasureDeadline { get; set; } = string.Empty;
        public List<int> ArboriculturalMeasureIds { get; set; } = new();
        public CreateCrownInspectionDto CrownInspection { get; set; } = new();
        public CreateTrunkInspectionDto TrunkInspection { get; set; } = new();  
        public CreateStemBaseInspectionDto StemBaseInspection { get; set; } = new();
    }
}
