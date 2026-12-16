using System.Security.Cryptography;
using System.Text;

namespace DotNet8.WebApi.Services
{
    /// <summary>
    /// Resolves the JWT signing key from the environment. The key is never stored in appsettings.json.
    /// Lookup order:
    ///   1. AppSettings:Token (env var AppSettings__Token)
    ///   2. JWT_SECRET_KEY (legacy name, still used by existing Railway deployments)
    /// Outside Development the app refuses to start without a key.
    /// </summary>
    public static class JwtSigningKey
    {
        public const string ConfigKey = "AppSettings:Token";
        public const string EnvVar = "AppSettings__Token";
        public const string LegacyEnvVar = "JWT_SECRET_KEY";

        // HS512 needs at least 512 bits of key material.
        public const int MinKeyBytes = 64;

        public static string Resolve(IConfiguration configuration, IHostEnvironment environment, ILogger? logger = null)
        {
            var key = configuration[ConfigKey];
            if (string.IsNullOrWhiteSpace(key))
            {
                key = configuration[LegacyEnvVar] ?? Environment.GetEnvironmentVariable(LegacyEnvVar);
            }

            if (string.IsNullOrWhiteSpace(key))
            {
                if (environment.IsDevelopment())
                {
                    logger?.LogWarning(
                        "No JWT signing key configured. Using a random key for this run; tokens become invalid on restart. " +
                        "Set {EnvVar} to keep tokens across restarts.", EnvVar);
                    return Convert.ToBase64String(RandomNumberGenerator.GetBytes(MinKeyBytes));
                }

                throw new InvalidOperationException(
                    $"JWT signing key is missing. Set the environment variable '{EnvVar}' " +
                    $"(at least {MinKeyBytes} bytes, e.g. `openssl rand -base64 64`).");
            }

            if (Encoding.UTF8.GetByteCount(key) < MinKeyBytes)
            {
                throw new InvalidOperationException(
                    $"JWT signing key is too short. '{EnvVar}' must be at least {MinKeyBytes} bytes.");
            }

            return key;
        }

        public static byte[] GetBytes(IConfiguration configuration)
        {
            var key = configuration[ConfigKey];
            if (string.IsNullOrWhiteSpace(key))
            {
                throw new InvalidOperationException($"JWT signing key '{ConfigKey}' is not configured.");
            }
            return Encoding.UTF8.GetBytes(key);
        }
    }
}
