using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using DotNet8.WebApi.Controllers;
using DotNet8.WebApi.Dtos;
using DotNet8.WebApi.Entities;
using DotNet8.WebApi.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;

namespace DotNet8.ScalarWebApi.Tests;

public class InspectionSuggestionsEndpointTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly WebApplicationFactory<Program> _factory;
    private readonly FakeAiClient _ai = new();

    public InspectionSuggestionsEndpointTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory.WithWebHostBuilder(builder =>
        {
            builder.UseEnvironment(Environments.Development);
            builder.ConfigureTestServices(services => services.AddSingleton<IInspectionAiClient>(_ai));
        });
    }

    private async Task<HttpClient> CreateLoggedInClientAsync()
    {
        var client = _factory.CreateClient();
        var suffix = Guid.NewGuid().ToString("N");
        var user = new UserDto { Username = $"ai-{suffix}", Password = "P@ssword123!", Email = $"ai-{suffix}@example.com" };
        (await client.PostAsJsonAsync("/api/Auth/Register", user)).EnsureSuccessStatusCode();
        var login = await client.PostAsJsonAsync("/api/Auth/Login", user);
        login.EnsureSuccessStatusCode();
        var token = (await login.Content.ReadFromJsonAsync<Dictionary<string, object>>())!
            .First(pair => pair.Key.Equals("token", StringComparison.OrdinalIgnoreCase) || pair.Key.Equals("accessToken", StringComparison.OrdinalIgnoreCase))
            .Value.ToString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static MultipartFormDataContent Form(string? transcript = null, int? treeId = null, params (string ContentType, int Bytes)[] images)
    {
        var form = new MultipartFormDataContent();
        if (transcript != null) form.Add(new StringContent(transcript), "Transcript");
        if (treeId != null) form.Add(new StringContent(treeId.Value.ToString()), "TreeId");
        foreach (var (contentType, bytes) in images)
        {
            var part = new ByteArrayContent(new byte[bytes]);
            part.Headers.ContentType = new MediaTypeHeaderValue(contentType);
            form.Add(part, "Images", "baum.jpg");
        }
        return form;
    }

    [Fact]
    public async Task Analyze_RequiresLogin()
    {
        using var client = _factory.CreateClient();
        var response = await client.PostAsync("/api/InspectionSuggestions/Analyze", Form("Totholz"));
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Analyze_ForwardsTranscriptPhotosAndTreeContext()
    {
        using var client = await CreateLoggedInClientAsync();
        var treeResponse = await client.PostAsJsonAsync("/api/Trees/Create", new CreateTreeDto
        {
            Number = Random.Shared.Next(1, int.MaxValue),
            Species = "Stieleiche",
            TreeSizeMeters = 18,
            TrunkDiameter1 = 60
        });
        treeResponse.EnsureSuccessStatusCode();
        var tree = await treeResponse.Content.ReadFromJsonAsync<Tree>();

        var response = await client.PostAsync(
            "/api/InspectionSuggestions/Analyze",
            Form(" Totholz in der Krone ", tree!.Id, ("image/jpeg", 2048)));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("{\"suggestion\":{}}", await response.Content.ReadAsStringAsync());
        var call = Assert.Single(_ai.Calls);
        Assert.Equal("Totholz in der Krone", call.Transcript);
        Assert.Equal("Stieleiche, Höhe 18 m, Stammdurchmesser 60 cm", call.TreeContext);
        Assert.Equal(new[] { 2048 }, call.ImageSizes);
    }

    [Fact]
    public async Task Analyze_RejectsEmptyRequestAndWrongFiles()
    {
        using var client = await CreateLoggedInClientAsync();

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/api/InspectionSuggestions/Analyze", Form("   "))).StatusCode);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType,
            (await client.PostAsync("/api/InspectionSuggestions/Analyze", Form(images: ("application/pdf", 10)))).StatusCode);
        var tooMany = Enumerable.Repeat(("image/jpeg", 10), InspectionSuggestionsController.MaxImages + 1).ToArray();
        Assert.Equal(HttpStatusCode.BadRequest,
            (await client.PostAsync("/api/InspectionSuggestions/Analyze", Form(images: tooMany))).StatusCode);
        Assert.Empty(_ai.Calls);
    }

    [Fact]
    public async Task Analyze_ForeignTree_Returns404()
    {
        using var owner = await CreateLoggedInClientAsync();
        var treeResponse = await owner.PostAsJsonAsync("/api/Trees/Create", new CreateTreeDto { Number = Random.Shared.Next(1, int.MaxValue), Species = "Linde" });
        var tree = await treeResponse.Content.ReadFromJsonAsync<Tree>();

        using var other = await CreateLoggedInClientAsync();
        var response = await other.PostAsync("/api/InspectionSuggestions/Analyze", Form("Totholz", tree!.Id));

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Empty(_ai.Calls);
    }

    [Fact]
    public async Task Status_ReportsWhetherAiIsConfigured()
    {
        using var client = await CreateLoggedInClientAsync();
        var status = await client.GetFromJsonAsync<JsonElement>("/api/InspectionSuggestions/Status");
        Assert.True(status.GetProperty("available").GetBoolean());
    }

    private sealed class FakeAiClient : IInspectionAiClient
    {
        public List<(string Transcript, string TreeContext, int[] ImageSizes)> Calls { get; } = new();

        public bool IsConfigured => true;

        public async Task<InspectionAiResult> AnalyzeAsync(string transcript, IReadOnlyList<InspectionAiImage> images, string treeContext, CancellationToken cancellationToken)
        {
            var sizes = new List<int>();
            foreach (var image in images)
            {
                using var buffer = new MemoryStream();
                await image.Content.CopyToAsync(buffer, cancellationToken);
                sizes.Add((int)buffer.Length);
            }
            Calls.Add((transcript, treeContext, sizes.ToArray()));
            return new InspectionAiResult(200, "{\"suggestion\":{}}");
        }
    }
}

public class InspectionAiClientTests
{
    private static InspectionAiClient CreateClient(Func<HttpRequestMessage, Task<HttpResponseMessage>> handler, string? url = "http://ai-service.railway.internal:8000/", string? token = "geheim")
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                [InspectionAiClient.UrlKey] = url,
                [InspectionAiClient.TokenKey] = token
            })
            .Build();
        return new InspectionAiClient(new HttpClient(new StubHandler(handler)), config, NullLogger<InspectionAiClient>.Instance);
    }

    [Fact]
    public async Task SendsMultipartWithTokenToAnalyzeEndpoint()
    {
        HttpRequestMessage? captured = null;
        string? body = null;
        var client = CreateClient(async request =>
        {
            captured = request;
            body = await request.Content!.ReadAsStringAsync();
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{\"ok\":true}", Encoding.UTF8, "application/json") };
        });

        var result = await client.AnalyzeAsync(
            "Pilz am Stammfuß",
            new[] { new InspectionAiImage(new MemoryStream(new byte[] { 1, 2, 3 }), "image/jpeg", "a.jpg") },
            "Linde",
            CancellationToken.None);

        Assert.Equal(200, result.StatusCode);
        Assert.Equal("{\"ok\":true}", result.JsonBody);
        Assert.Equal("http://ai-service.railway.internal:8000/analyze", captured!.RequestUri!.ToString());
        Assert.Equal("geheim", captured.Headers.GetValues("X-Internal-Token").Single());
        Assert.Contains("Pilz am Stammfuß", body);
        Assert.Contains("name=images", body);
        Assert.Contains("Linde", body);
    }

    [Fact]
    public async Task PassesServiceErrorsThrough()
    {
        var client = CreateClient(_ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.TooManyRequests)
        {
            Content = new StringContent("{\"detail\":\"Kontingent aufgebraucht\"}")
        }));

        var result = await client.AnalyzeAsync("Totholz", Array.Empty<InspectionAiImage>(), "", CancellationToken.None);

        Assert.Equal(429, result.StatusCode);
        Assert.Contains("Kontingent aufgebraucht", result.JsonBody);
    }

    [Fact]
    public async Task WrongToken_BecomesConfigurationError()
    {
        var client = CreateClient(_ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Unauthorized)
        {
            Content = new StringContent("{\"detail\":\"Nicht berechtigt.\"}")
        }));

        var result = await client.AnalyzeAsync("Totholz", Array.Empty<InspectionAiImage>(), "", CancellationToken.None);

        Assert.Equal(503, result.StatusCode);
    }

    [Fact]
    public async Task UnreachableOrUnconfigured_Returns503()
    {
        var unreachable = CreateClient(_ => throw new HttpRequestException("Name or service not known"));
        Assert.Equal(503, (await unreachable.AnalyzeAsync("Totholz", Array.Empty<InspectionAiImage>(), "", CancellationToken.None)).StatusCode);

        var unconfigured = CreateClient(_ => throw new InvalidOperationException("darf nicht aufgerufen werden"), url: null);
        Assert.False(unconfigured.IsConfigured);
        Assert.Equal(503, (await unconfigured.AnalyzeAsync("Totholz", Array.Empty<InspectionAiImage>(), "", CancellationToken.None)).StatusCode);
    }

    private sealed class StubHandler(Func<HttpRequestMessage, Task<HttpResponseMessage>> handler) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) => handler(request);
    }
}
