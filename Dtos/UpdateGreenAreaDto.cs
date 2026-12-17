using System.ComponentModel.DataAnnotations;

namespace DotNet8.WebApi.Dtos
{
    public class UpdateGreenAreaDto
    {
        public string Name { get; set; } = string.Empty;
        public double Longitude { get; set; }
        public double Latitude { get; set; }

        [MaxLength(200)]
        public string? ContactName { get; set; }

        [EmailAddress]
        [MaxLength(320)]
        public string? ContactEmail { get; set; }
    }
}
