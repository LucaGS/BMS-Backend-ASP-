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

        /// <summary>Bereits gespeicherte Fotos dieses Baums, die mit ausgewertet werden sollen.</summary>
        public List<int> ImageIds { get; set; } = new();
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
        ICurrentUserService currentUserService) : AiSuggestionControllerBase(aiClient)
    {
        /// <summary>Zeigt dem Frontend, ob die KI-Knöpfe angeboten werden sollen.</summary>
        [HttpGet("Status")]
        public IActionResult GetStatus() => Ok(new { available = AiClient.IsConfigured });

        [HttpPost("Analyze")]
        [EnableRateLimiting(RateLimitPolicy)]
        [RequestSizeLimit(MaxRequestBytes)]
        [RequestFormLimits(MultipartBodyLengthLimit = MaxRequestBytes)]
        public async Task<IActionResult> Analyze([FromForm] InspectionSuggestionRequest request, CancellationToken cancellationToken)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }

            var transcript = (request.Transcript ?? string.Empty).Trim();
            var uploads = NonEmpty(request.Images);
            var imageIds = request.ImageIds.Distinct().ToList();
            if (imageIds.Count > 0 && request.TreeId == null)
            {
                return Detail(StatusCodes.Status400BadRequest, "Gespeicherte Fotos nur zusammen mit dem Baum.");
            }
            var invalid = ValidateInput(transcript, uploads, imageIds.Count);
            if (invalid != null)
            {
                return invalid;
            }

            var treeContext = string.Empty;
            var storedImages = new List<InspectionAiImage>();
            if (request.TreeId is int treeId)
            {
                var tree = await context.Trees.AsNoTracking()
                    .FirstOrDefaultAsync(t => t.Id == treeId && t.UserId == userId, cancellationToken);
                if (tree == null)
                {
                    return NotFound();
                }
                treeContext = DescribeTree(tree);

                if (imageIds.Count > 0)
                {
                    // Nur Fotos genau dieses (eigenen) Baums.
                    var images = await context.Images.AsNoTracking()
                        .Where(img => img.TreeId == treeId && imageIds.Contains(img.Id))
                        .ToListAsync(cancellationToken);
                    if (images.Count != imageIds.Count)
                    {
                        return NotFound();
                    }
                    storedImages.AddRange(images.Select(img => new InspectionAiImage(
                        new MemoryStream(img.Data, writable: false),
                        string.IsNullOrWhiteSpace(img.ContentType) ? "image/jpeg" : img.ContentType,
                        string.IsNullOrWhiteSpace(img.FileName) ? $"foto-{img.Id}.jpg" : img.FileName)));
                }
            }

            var fields = new Dictionary<string, string> { ["transcript"] = transcript, ["treeContext"] = treeContext };
            return await ForwardAsync(IInspectionAiClient.InspectionPath, fields, uploads, storedImages, cancellationToken);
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
    }
}
