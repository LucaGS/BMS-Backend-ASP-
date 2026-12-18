using System.Net.Http.Headers;
using System.Text.Json;

namespace DotNet8.WebApi.Services
{
    /// <summary>Antwort des KI-Dienstes: HTTP-Status und JSON-Body, unverändert weitergereicht.</summary>
    public record InspectionAiResult(int StatusCode, string JsonBody);

    public record InspectionAiImage(Stream Content, string ContentType, string FileName);

    /// <summary>
    /// Ruft den Python-KI-Dienst (ai-service) über Railways privates Netz auf.
    /// Konfiguration: AI_SERVICE_URL (z. B. http://ai-service.railway.internal:8000) und AI_SERVICE_TOKEN.
    /// </summary>
    public interface IInspectionAiClient
    {
        public const string InspectionPath = "/analyze";
        public const string TreePath = "/analyze-tree";

        bool IsConfigured { get; }

        /// <summary>
        /// Schickt Textfelder und Fotos als multipart an einen Endpunkt des KI-Dienstes
        /// (<see cref="InspectionPath"/> oder <see cref="TreePath"/>).
        /// </summary>
        Task<InspectionAiResult> AnalyzeAsync(
            string path,
            IReadOnlyDictionary<string, string> fields,
            IReadOnlyList<InspectionAiImage> images,
            CancellationToken cancellationToken);
    }

    public class InspectionAiClient(HttpClient httpClient, IConfiguration configuration, ILogger<InspectionAiClient> logger)
        : IInspectionAiClient
    {
        public const string UrlKey = "AI_SERVICE_URL";
        public const string TokenKey = "AI_SERVICE_TOKEN";

        private string BaseUrl => (configuration[UrlKey] ?? string.Empty).Trim().TrimEnd('/');

        public bool IsConfigured => Uri.TryCreate(BaseUrl, UriKind.Absolute, out _);

        public async Task<InspectionAiResult> AnalyzeAsync(
            string path,
            IReadOnlyDictionary<string, string> fields,
            IReadOnlyList<InspectionAiImage> images,
            CancellationToken cancellationToken)
        {
            if (!IsConfigured)
            {
                return Error(StatusCodes.Status503ServiceUnavailable, "Die KI-Auswertung ist noch nicht eingerichtet.");
            }

            using var form = new MultipartFormDataContent();
            foreach (var (name, value) in fields)
            {
                form.Add(new StringContent(value), name);
            }
            foreach (var image in images)
            {
                var part = new StreamContent(image.Content);
                part.Headers.ContentType = new MediaTypeHeaderValue(image.ContentType);
                form.Add(part, "images", string.IsNullOrWhiteSpace(image.FileName) ? "foto.jpg" : image.FileName);
            }

            using var request = new HttpRequestMessage(HttpMethod.Post, $"{BaseUrl}{path}") { Content = form };
            var token = configuration[TokenKey];
            if (!string.IsNullOrWhiteSpace(token))
            {
                request.Headers.Add("X-Internal-Token", token);
            }

            try
            {
                using var response = await httpClient.SendAsync(request, cancellationToken);
                var body = await response.Content.ReadAsStringAsync(cancellationToken);
                if (!IsJson(body))
                {
                    logger.LogWarning("KI-Dienst lieferte kein JSON (Status {Status}).", (int)response.StatusCode);
                    return Error(StatusCodes.Status502BadGateway, "Die KI-Auswertung hat nicht geklappt.");
                }

                if ((int)response.StatusCode == StatusCodes.Status401Unauthorized)
                {
                    // Token zwischen Backend und KI-Dienst stimmt nicht: Konfigurationsfehler, nicht Sache des Nutzers.
                    logger.LogError("KI-Dienst lehnt das AI_SERVICE_TOKEN ab.");
                    return Error(StatusCodes.Status503ServiceUnavailable, "Die KI-Auswertung ist falsch eingerichtet.");
                }

                return new InspectionAiResult((int)response.StatusCode, body);
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
            {
                logger.LogWarning(ex, "KI-Dienst nicht erreichbar.");
                return Error(StatusCodes.Status503ServiceUnavailable, "Die KI-Auswertung ist gerade nicht erreichbar.");
            }
        }

        private static InspectionAiResult Error(int statusCode, string detail) =>
            new(statusCode, JsonSerializer.Serialize(new { detail }));

        private static bool IsJson(string body)
        {
            try
            {
                using var _ = JsonDocument.Parse(body);
                return true;
            }
            catch (JsonException)
            {
                return false;
            }
        }
    }
}
