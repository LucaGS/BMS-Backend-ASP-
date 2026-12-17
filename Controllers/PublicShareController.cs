using DotNet8.WebApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace DotNet8.WebApi.Controllers
{
    /// <summary>
    /// Oeffentliche, schreibgeschuetzte Kundenansicht einer Gruenflaeche.
    /// Zugriff nur ueber einen gueltigen, nicht widerrufenen und nicht abgelaufenen Token.
    /// Ungueltige Tokens liefern immer 404, damit man nicht erkennen kann, ob es sie gab.
    /// </summary>
    [ApiController]
    [Route("api/Public/Share")]
    [AllowAnonymous]
    [EnableRateLimiting(PublicShareController.RateLimitPolicy)]
    public class PublicShareController(IShareLinkService shareLinkService) : Controller
    {
        public const string RateLimitPolicy = "public-share";

        [HttpGet("{token}")]
        public async Task<IActionResult> Get(string token)
        {
            var view = await shareLinkService.GetPublicViewAsync(token);
            if (view == null)
            {
                return NotFound();
            }

            Response.Headers.CacheControl = "no-store";
            Response.Headers["X-Robots-Tag"] = "noindex, nofollow";
            return Ok(view);
        }

        [HttpGet("{token}/Images/{imageId}")]
        public async Task<IActionResult> GetImage(string token, int imageId)
        {
            var image = await shareLinkService.GetPublicImageAsync(token, imageId);
            if (image == null)
            {
                return NotFound();
            }

            Response.Headers.CacheControl = "private, max-age=3600";
            Response.Headers["X-Robots-Tag"] = "noindex, nofollow";
            var contentType = string.IsNullOrWhiteSpace(image.ContentType) ? "application/octet-stream" : image.ContentType;
            return File(image.Data, contentType);
        }
    }
}
