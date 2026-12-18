using DotNet8.WebApi.Data;
using DotNet8.WebApi.Dtos;
using DotNet8.WebApi.Entities;
using Microsoft.EntityFrameworkCore;

namespace DotNet8.WebApi.Services
{
    public class ImageService(AppDbContext context) : IImageService
    {
        public async Task<ImageMetadataDto> CreateImage(CreateImageDto request, int userId)
        {
            var treeOwnedByUser = await context.Trees
                .AnyAsync(tree => tree.Id == request.TreeId && tree.UserId == userId);
            if (!treeOwnedByUser)
            {
                throw new InvalidOperationException(
                    $"Tree with id {request.TreeId} not found for the current user.");
            }

            var image = new Image
            {
                TreeId = request.TreeId,
                FileName = request.FileName,
                ContentType = request.ContentType,
                Data = request.Data
            };

            context.Images.Add(image);
            await context.SaveChangesAsync();

            return ToMetadata(image);
        }

        public async Task<ImageMetadataDto?> GetLastImage(int treeId, int userId)
        {
            return await OwnedImages(userId)
                .Where(img => img.TreeId == treeId)
                .OrderByDescending(img => img.Id)
                .Select(MetadataProjection)
                .FirstOrDefaultAsync();
        }

        public async Task<List<ImageMetadataDto>> GetImages(int treeId, int userId)
        {
            // Only metadata is selected here: the (potentially large) Data column is never read.
            return await OwnedImages(userId)
                .Where(img => img.TreeId == treeId)
                .OrderBy(img => img.Id)
                .Select(MetadataProjection)
                .ToListAsync();
        }

        public async Task<Image?> GetImageContentAsync(int imageId, int userId)
        {
            return await OwnedImages(userId)
                .AsNoTracking()
                .SingleOrDefaultAsync(img => img.Id == imageId);
        }

        public async Task<bool> ImageExistsAsync(int imageId, int userId)
        {
            return await OwnedImages(userId).AnyAsync(img => img.Id == imageId);
        }

        public async Task<ImageMetadataDto?> UpdateImageAsync(int imageId, UpdateImageDto request, int userId)
        {
            var image = await OwnedImages(userId)
                .SingleOrDefaultAsync(img => img.Id == imageId);

            if (image == null)
            {
                return null;
            }

            // Image content is addressed by id and cached by clients as immutable,
            // so an update stores a new image (new id) and removes the old one.
            var replacement = new Image
            {
                TreeId = image.TreeId,
                FileName = request.FileName,
                ContentType = request.ContentType,
                Data = request.Data
            };

            context.Images.Add(replacement);
            context.Images.Remove(image);
            await context.SaveChangesAsync();
            return ToMetadata(replacement);
        }

        public async Task<bool> DeleteImageAsync(int imageId, int userId)
        {
            var image = await OwnedImages(userId)
                .SingleOrDefaultAsync(img => img.Id == imageId);

            if (image == null)
            {
                return false;
            }

            context.Images.Remove(image);
            await context.SaveChangesAsync();
            return true;
        }

        private IQueryable<Image> OwnedImages(int userId) =>
            context.Images.Where(img => context.Trees.Any(tree => tree.Id == img.TreeId && tree.UserId == userId));

        private static readonly System.Linq.Expressions.Expression<Func<Image, ImageMetadataDto>> MetadataProjection =
            img => new ImageMetadataDto
            {
                Id = img.Id,
                TreeId = img.TreeId,
                FileName = img.FileName,
                ContentType = img.ContentType,
                SizeBytes = img.Data.Length,
                ContentUrl = "api/Images/" + img.Id + "/content"
            };

        private static ImageMetadataDto ToMetadata(Image image) => new()
        {
            Id = image.Id,
            TreeId = image.TreeId,
            FileName = image.FileName,
            ContentType = image.ContentType,
            SizeBytes = image.Data.Length,
            ContentUrl = ImageMetadataDto.BuildContentUrl(image.Id)
        };
    }
}
