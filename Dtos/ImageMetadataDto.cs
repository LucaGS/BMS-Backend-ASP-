namespace DotNet8.WebApi.Dtos
{
    /// <summary>
    /// Image information without the binary payload. The bytes are served separately
    /// (and cacheably) by <c>GET api/Images/{id}/content</c>.
    /// </summary>
    public class ImageMetadataDto
    {
        public int Id { get; set; }
        public int TreeId { get; set; }
        public string FileName { get; set; } = string.Empty;
        public string ContentType { get; set; } = string.Empty;
        public long SizeBytes { get; set; }
        public string ContentUrl { get; set; } = string.Empty;

        public static string BuildContentUrl(int imageId) => $"api/Images/{imageId}/content";
    }
}
