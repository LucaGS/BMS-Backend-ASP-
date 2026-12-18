using DotNet8.WebApi.Dtos;
using DotNet8.WebApi.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DotNet8.WebApi.Controllers
{
    /// <summary>Verwaltung der Kunden-Links einer Gruenflaeche (nur fuer den eingeloggten Besitzer).</summary>
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class ShareLinksController(IShareLinkService shareLinkService, ICurrentUserService currentUserService) : Controller
    {
        [HttpGet("ByGreenArea/{greenAreaId}")]
        public async Task<IActionResult> GetByGreenArea(int greenAreaId)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }

            return Ok(await shareLinkService.GetByGreenAreaAsync(greenAreaId, userId));
        }

        [HttpPost("Create")]
        public async Task<IActionResult> Create(CreateShareLinkDto request)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }

            if (request.ExpiresInDays is < 0)
            {
                return BadRequest("ExpiresInDays must not be negative.");
            }

            var link = await shareLinkService.CreateAsync(request, userId);
            return link == null ? NotFound() : Ok(link);
        }

        [HttpDelete("{shareLinkId}")]
        public async Task<IActionResult> Revoke(int shareLinkId)
        {
            if (!currentUserService.TryGetUserId(out var userId))
            {
                return Unauthorized("User ID not found in token.");
            }

            return await shareLinkService.RevokeAsync(shareLinkId, userId) ? NoContent() : NotFound();
        }
    }
}
