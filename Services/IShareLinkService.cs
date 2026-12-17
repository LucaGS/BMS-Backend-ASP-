using DotNet8.WebApi.Dtos;
using DotNet8.WebApi.Entities;

namespace DotNet8.WebApi.Services
{
    /// <summary>Lesezugaenge per Link fuer Gruenflaechen (Kundenansicht ohne Login).</summary>
    public interface IShareLinkService
    {
        /// <summary>Erzeugt einen neuen Link. Null, wenn die Gruenflaeche dem Nutzer nicht gehoert.</summary>
        Task<ShareLinkDto?> CreateAsync(CreateShareLinkDto request, int userId);

        /// <summary>Alle nicht widerrufenen Links einer Gruenflaeche des Nutzers (auch abgelaufene).</summary>
        Task<List<ShareLinkDto>> GetByGreenAreaAsync(int greenAreaId, int userId);

        /// <summary>Widerruft einen Link. False, wenn er nicht existiert oder nicht dem Nutzer gehoert.</summary>
        Task<bool> RevokeAsync(int shareLinkId, int userId);

        /// <summary>Kundenansicht fuer einen gueltigen Token, sonst null.</summary>
        Task<PublicGreenAreaDto?> GetPublicViewAsync(string token);

        /// <summary>Ein Bild, aber nur wenn es zu einem Baum der freigegebenen Gruenflaeche gehoert.</summary>
        Task<Image?> GetPublicImageAsync(string token, int imageId);
    }
}
