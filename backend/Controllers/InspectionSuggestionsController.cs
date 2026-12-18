using System.Globalization;
using DotNet8.WebApi.Data;
using DotNet8.WebApi.Entities;
using DotNet8.WebApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace DotNet8.WebApi.Controllers
{
    public class InspectionSuggestionRequest
    {
        /// <summary>Diktierter Befund aus der Spracheingabe des Browsers.</summary>
        public string? Transcript { get; set; }

        /// <summary>Optional: Baum, für den kontrolliert wird. Art und Maße gehen als Kontext an die KI.</summary>
        public int? TreeId { get; set; }

        public List<IFormFile> Images { get; set; } = new();
    }

    /// <summary>
    /// KI-Vorschlag für das Kontrollformular aus Fotos und Diktat. Speichert nichts:
    /// der Kontrolleur übernimmt den Vorschlag im Formular und speichert wie gewohnt.
    /// </summary>
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class InspectionSuggestionsController(
        IInspectionAiClient aiClient,
        AppDbContext context,
        ICurrentUserService currentUserService) : ControllerBase
    {
        public const string RateLimitPolicy = "inspection-suggestions";
        public const int MaxImages = 4;
        public const long MaxImageBytes = 5 * 1024 * 1024;
        public const int MaxTranscriptLength = 8000;

        private static readonly HashSet<string> AllowedContentTypes = new(StringComparer.OrdinalIgnoreCase)
        {
            "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"
        };

        /// <summary>Zeigt dem Frontend, ob der KI-Knopf angeboten werden soll.</summary>
        [HttpGet("Status")]
        public IActionResult GetStatus() => Ok(new { available = aiClient.IsConfigured });

        [HttpPost("Analyze")]
        [EnableRateLimiting(RateLimitPolicy)]
        [RequestSizeLimit(MaxImages * MaxImageBytes + 1024 * 1024)]
        [RequestFormLimits(MultipartBodyLengthLimit = MaxImages * MaxImageBytes + 1024 * 1024)]
        public async Task<IActionResult> Analyze([FromForm] InspectionSuggestionRequest request, CancellationToken cancellationToken)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }

            var transcript = (request.Transcript ?? string.Empty).Trim();
            var images = request.Images.Where(image => image.Length > 0).ToList();

            if (transcript.Length == 0 && images.Count == 0)
            {
                return Problem(StatusCodes.Status400BadRequest, "Bitte ein Foto aufnehmen oder einen Befund diktieren.");
            }
            if (transcript.Length > MaxTranscriptLength)
            {
                return Problem(StatusCodes.Status400BadRequest, "Das Diktat ist zu lang.");
            }
            if (images.Count > MaxImages)
            {
                return Problem(StatusCodes.Status400BadRequest, $"Höchstens {MaxImages} Fotos pro Auswertung.");
            }
            if (images.Any(image => !AllowedContentTypes.Contains(image.ContentType ?? string.Empty)))
            {
                return Problem(StatusCodes.Status415UnsupportedMediaType, "Bitte nur Fotos (JPEG, PNG, WebP oder HEIC) verwenden.");
            }
            if (images.Any(image => image.Length > MaxImageBytes))
            {
                return Problem(StatusCodes.Status413PayloadTooLarge, "Ein Foto ist zu groß.");
            }

            var treeContext = string.Empty;
            if (request.TreeId is int treeId)
            {
                var tree = await context.Trees.AsNoTracking()
                    .FirstOrDefaultAsync(t => t.Id == treeId && t.UserId == userId, cancellationToken);
                if (tree == null)
                {
                    return NotFound();
                }
                treeContext = DescribeTree(tree);
            }

            var streams = images.Select(image => image.OpenReadStream()).ToList();
            try
            {
                var aiImages = images
                    .Select((image, index) => new InspectionAiImage(streams[index], image.ContentType!, image.FileName))
                    .ToList();
                var result = await aiClient.AnalyzeAsync(transcript, aiImages, treeContext, cancellationToken);
                return new ContentResult
                {
                    StatusCode = result.StatusCode,
                    Content = result.JsonBody,
                    ContentType = "application/json; charset=utf-8"
                };
            }
            finally
            {
                foreach (var stream in streams)
                {
                    await stream.DisposeAsync();
                }
            }
        }

        /// <summary>Kurzbeschreibung des Baums für die KI, z. B. "Stieleiche, Höhe 18 m, Stammdurchmesser 60 cm".</summary>
        public static string DescribeTree(Tree tree)
        {
            static string Number(double value) => value.ToString("0.##", CultureInfo.GetCultureInfo("de-DE"));

            var parts = new List<string>();
            if (!string.IsNullOrWhiteSpace(tree.Species)) parts.Add(tree.Species.Trim());
            if (tree.TreeSizeMeters > 0) parts.Add($"Höhe {Number(tree.TreeSizeMeters)} m");
            if (tree.CrownDiameterMeters > 0) parts.Add($"Kronendurchmesser {Number(tree.CrownDiameterMeters)} m");
            var diameters = new[] { tree.TrunkDiameter1, tree.TrunkDiameter2, tree.TrunkDiameter3 }.Where(d => d > 0).ToList();
            if (diameters.Count > 0) parts.Add($"Stammdurchmesser {string.Join(" / ", diameters.Select(Number))} cm");
            if (tree.NumberOfTrunks > 1) parts.Add($"{tree.NumberOfTrunks} Stämme");
            if (!string.IsNullOrWhiteSpace(tree.CrownShape)) parts.Add($"Kronenform {tree.CrownShape.Trim()}");
            return string.Join(", ", parts);
        }

        private ObjectResult Problem(int statusCode, string detail) =>
            StatusCode(statusCode, new { detail });
    }
}
