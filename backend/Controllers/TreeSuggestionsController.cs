using DotNet8.WebApi.Data;
using DotNet8.WebApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace DotNet8.WebApi.Controllers
{
    public class TreeSuggestionRequest
    {
        /// <summary>Diktat zum neuen Baum, z. B. "Spitzahorn, Umfang 1,40 m, etwa 15 m hoch".</summary>
        public string? Transcript { get; set; }

        /// <summary>Optional: Grünfläche, in der der Baum angelegt wird (Name geht als Kontext an die KI).</summary>
        public int? GreenAreaId { get; set; }

        public List<IFormFile> Images { get; set; } = new();
    }

    /// <summary>KI-Vorschlag für das Formular "Baum anlegen" aus Fotos und Diktat. Speichert nichts.</summary>
    [Authorize]
    [ApiController]
    [Route("api/[controller]")]
    public class TreeSuggestionsController(
        IInspectionAiClient aiClient,
        AppDbContext context,
        ICurrentUserService currentUserService) : AiSuggestionControllerBase(aiClient)
    {
        [HttpPost("Analyze")]
        [EnableRateLimiting(RateLimitPolicy)]
        [RequestSizeLimit(MaxRequestBytes)]
        [RequestFormLimits(MultipartBodyLengthLimit = MaxRequestBytes)]
        public async Task<IActionResult> Analyze([FromForm] TreeSuggestionRequest request, CancellationToken cancellationToken)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }

            var transcript = (request.Transcript ?? string.Empty).Trim();
            var uploads = NonEmpty(request.Images);
            var invalid = ValidateInput(transcript, uploads);
            if (invalid != null)
            {
                return invalid;
            }

            var areaContext = string.Empty;
            if (request.GreenAreaId is int greenAreaId)
            {
                var areaName = await context.GreenAreas.AsNoTracking()
                    .Where(area => area.Id == greenAreaId && area.UserId == userId)
                    .Select(area => area.Name)
                    .FirstOrDefaultAsync(cancellationToken);
                if (areaName == null)
                {
                    return NotFound();
                }
                areaContext = areaName;
            }

            var fields = new Dictionary<string, string> { ["transcript"] = transcript, ["areaContext"] = areaContext };
            return await ForwardAsync(IInspectionAiClient.TreePath, fields, uploads, Array.Empty<InspectionAiImage>(), cancellationToken);
        }
    }
}
