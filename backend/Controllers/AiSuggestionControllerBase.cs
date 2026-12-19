using System.Diagnostics;
using DotNet8.WebApi.Extensions;
using DotNet8.WebApi.Services;
using DotNet8.WebApi.Services.Admin;
using Microsoft.AspNetCore.Mvc;

namespace DotNet8.WebApi.Controllers
{
    /// <summary>
    /// Gemeinsame Prüfung und Weiterleitung für KI-Vorschläge (Kontrolle und neuer Baum).
    /// Die Controller speichern nichts; der Nutzer übernimmt den Vorschlag im Formular.
    /// </summary>
    public abstract class AiSuggestionControllerBase(IInspectionAiClient aiClient) : ControllerBase
    {
        public const string RateLimitPolicy = "inspection-suggestions";
        public const int MaxImages = 4;
        public const long MaxImageBytes = 5 * 1024 * 1024;
        public const long MaxRequestBytes = MaxImages * MaxImageBytes + 1024 * 1024;
        public const int MaxTranscriptLength = 8000;

        private static readonly HashSet<string> AllowedContentTypes = new(StringComparer.OrdinalIgnoreCase)
        {
            "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"
        };

        protected IInspectionAiClient AiClient => aiClient;

        /// <summary>Gibt eine Fehlerantwort zurück oder null, wenn die Eingaben passen.</summary>
        protected IActionResult? ValidateInput(string transcript, IReadOnlyList<IFormFile> uploads, int storedImageCount = 0)
        {
            if (transcript.Length == 0 && uploads.Count == 0 && storedImageCount == 0)
            {
                return Detail(StatusCodes.Status400BadRequest, "Bitte ein Foto aufnehmen oder einen Befund diktieren.");
            }
            if (transcript.Length > MaxTranscriptLength)
            {
                return Detail(StatusCodes.Status400BadRequest, "Das Diktat ist zu lang.");
            }
            if (uploads.Count + storedImageCount > MaxImages)
            {
                return Detail(StatusCodes.Status400BadRequest, $"Höchstens {MaxImages} Fotos pro Auswertung.");
            }
            if (uploads.Any(image => !AllowedContentTypes.Contains(image.ContentType ?? string.Empty)))
            {
                return Detail(StatusCodes.Status415UnsupportedMediaType, "Bitte nur Fotos (JPEG, PNG, WebP oder HEIC) verwenden.");
            }
            if (uploads.Any(image => image.Length > MaxImageBytes))
            {
                return Detail(StatusCodes.Status413PayloadTooLarge, "Ein Foto ist zu groß.");
            }
            return null;
        }

        /// <summary>Leitet Felder, hochgeladene und gespeicherte Fotos an den KI-Dienst weiter.</summary>
        protected async Task<IActionResult> ForwardAsync(
            string path,
            IReadOnlyDictionary<string, string> fields,
            IReadOnlyList<IFormFile> uploads,
            IReadOnlyList<InspectionAiImage> storedImages,
            CancellationToken cancellationToken)
        {
            var streams = uploads.Select(image => image.OpenReadStream()).ToList();
            try
            {
                var images = uploads
                    .Select((image, index) => new InspectionAiImage(streams[index], image.ContentType!, image.FileName))
                    .Concat(storedImages)
                    .ToList();
                var watch = Stopwatch.StartNew();
                var result = await aiClient.AnalyzeAsync(path, fields, images, cancellationToken);
                await RecordUsageAsync(path, result.StatusCode, images.Count, fields.GetValueOrDefault("transcript")?.Length ?? 0, watch.Elapsed);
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

        /// <summary>Speichert den Aufruf für Nutzungsstatistik und Kosten im Admin-Dashboard.</summary>
        private async Task RecordUsageAsync(string path, int statusCode, int imageCount, int transcriptLength, TimeSpan duration)
        {
            var recorder = HttpContext?.RequestServices.GetService<AiUsageRecorder>();
            if (recorder == null || !User.TryGetUserId(out var userId))
            {
                return;
            }
            var kind = path == IInspectionAiClient.TreePath ? "tree" : "inspection";
            await recorder.RecordAsync(userId, kind, statusCode, imageCount, transcriptLength, duration);
        }

        protected static List<IFormFile> NonEmpty(IEnumerable<IFormFile>? uploads) =>
            (uploads ?? Enumerable.Empty<IFormFile>()).Where(image => image.Length > 0).ToList();

        protected ObjectResult Detail(int statusCode, string detail) => StatusCode(statusCode, new { detail });
    }
}
