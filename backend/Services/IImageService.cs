using DotNet8.WebApi.Dtos;
using DotNet8.WebApi.Entities;

namespace DotNet8.WebApi.Services
{
    public interface IImageService
    {
        /// <summary>
        /// Creates a new image for a tree owned by the specified user.
        /// </summary>
        /// <param name="request">The creation payload supplied by the client.</param>
        /// <param name="userId">The identifier of the owning user.</param>
        /// <returns>The metadata of the stored image (without the binary payload).</returns>
        Task<ImageMetadataDto> CreateImage(CreateImageDto request, int userId);

        /// <summary>
        /// Lists the images of a tree without their binary payload.
        /// </summary>
        /// <param name="treeId">The Id of the Tree, supplied by the client</param>
        /// <param name="userId">The identifier of the owning user.</param>
        /// <returns>Metadata of all images of the tree, oldest first.</returns>
        Task<List<ImageMetadataDto>> GetImages(int treeId, int userId);

        /// <summary>
        /// Returns the metadata of the newest image of a tree.
        /// </summary>
        /// <param name="treeId">The Id of the Tree, supplied by the client</param>
        /// <param name="userId">The identifier of the owning user.</param>
        Task<ImageMetadataDto?> GetLastImage(int treeId, int userId);

        /// <summary>
        /// Loads a single image including its binary payload, if the related tree belongs to the user.
        /// </summary>
        Task<Image?> GetImageContentAsync(int imageId, int userId);

        /// <summary>
        /// Checks whether an image exists and belongs to the user, without loading its payload.
        /// </summary>
        Task<bool> ImageExistsAsync(int imageId, int userId);

        /// <summary>
        /// Replaces an image if the related tree belongs to the user. The replacement gets a new id,
        /// because image content is cached by id on the client.
        /// </summary>
        /// <param name="imageId">The Id of the image to update</param>
        /// <param name="request">The updated image payload</param>
        /// <param name="userId">The identifier of the owning user.</param>
        Task<ImageMetadataDto?> UpdateImageAsync(int imageId, UpdateImageDto request, int userId);

        /// <summary>
        /// Deletes an image if the related tree belongs to the user.
        /// </summary>
        /// <param name="imageId">The Id of the image to delete</param>
        /// <param name="userId">The identifier of the owning user.</param>
        Task<bool> DeleteImageAsync(int imageId, int userId);
    }
}
