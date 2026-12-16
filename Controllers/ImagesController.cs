using DotNet8.WebApi.Dtos;
using DotNet8.WebApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace DotNet8.WebApi.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class ImagesController(ICurrentUserService currentUserService , IImageService imageService) : Controller
    {

        [HttpGet("GetImages/{treeId}")]
        public async Task<IActionResult> GetImages(int treeId)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }
            var images = await imageService.GetImages(treeId, userId);
            return Ok(images);
        }
        /// <summary>
        /// Serves the binary image. Image ids are never reused for other content (updates create
        /// a new id), so the response is cached by the browser as immutable and revalidated
        /// via ETag without reading the image data from the database.
        /// </summary>
        [HttpGet("{imageId:int}/content")]
        public async Task<IActionResult> GetImageContent(int imageId)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }

            var etag = new EntityTagHeaderValue($"\"img-{imageId}\"");
            var requestHeaders = Request.GetTypedHeaders();
            if (requestHeaders.IfNoneMatch?.Any(tag => tag.Compare(etag, useStrongComparison: false)) == true)
            {
                if (!await imageService.ImageExistsAsync(imageId, userId))
                {
                    return NotFound();
                }

                SetImageCacheHeaders(etag);
                return StatusCode(StatusCodes.Status304NotModified);
            }

            var image = await imageService.GetImageContentAsync(imageId, userId);
            if (image == null)
            {
                return NotFound();
            }

            SetImageCacheHeaders(etag);
            var contentType = string.IsNullOrWhiteSpace(image.ContentType) ? "application/octet-stream" : image.ContentType;
            return File(image.Data, contentType);
        }

        private void SetImageCacheHeaders(EntityTagHeaderValue etag)
        {
            var headers = Response.GetTypedHeaders();
            headers.ETag = etag;
            headers.CacheControl = new CacheControlHeaderValue
            {
                Private = true,
                MaxAge = TimeSpan.FromDays(365),
                Extensions = { new NameValueHeaderValue("immutable") }
            };
        }

        [HttpPost("CreateImage")]
        public async Task<IActionResult> CreateImage(CreateImageDto request)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }
            var image = await imageService.CreateImage(request, userId);
            return Ok(image);
        }

        [HttpPut("{imageId}")]
        public async Task<IActionResult> UpdateImage(int imageId, UpdateImageDto request)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }

            var updated = await imageService.UpdateImageAsync(imageId, request, userId);
            if (updated == null)
            {
                return NotFound();
            }

            return Ok(updated);
        }

        [HttpDelete("{imageId}")]
        public async Task<IActionResult> DeleteImage(int imageId)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }

            var deleted = await imageService.DeleteImageAsync(imageId, userId);
            if (!deleted)
            {
                return NotFound();
            }

            return NoContent();
        }
    }
}
