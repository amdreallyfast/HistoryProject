using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Newtonsoft.Json.Serialization;
using WebAPI;
using WebAPI.Accounts;
using WebAPI.Models;

var builder = WebApplication.CreateBuilder(args);

string dbConnStr;
if (builder.Environment.IsDevelopment())
{
    // Local dev: connection string from appsettings.Development.json (gitignored)
    dbConnStr = builder.Configuration.GetConnectionString("LocalDb")
        ?? throw new InvalidOperationException("ConnectionStrings:LocalDb not set in appsettings.Development.json");
}
else
{
    // Azure: Managed Identity authenticates — no password needed
    var sqlServer = builder.Configuration["AzureSql:Server"]
        ?? throw new InvalidOperationException("AzureSql:Server not configured");
    var sqlDb = builder.Configuration["AzureSql:Database"]
        ?? throw new InvalidOperationException("AzureSql:Database not configured");
    dbConnStr = $"Server=tcp:{sqlServer},1433;Database={sqlDb};Authentication=Active Directory Managed Identity;Encrypt=True;";
}

// Add services to the container.
builder.Services.AddDbContext<HistoryProjectDbContext>(options =>
{
    options.UseSqlServer(dbConnStr, sql => sql
        .EnableRetryOnFailure(
            maxRetryCount: 6,
            maxRetryDelay: TimeSpan.FromSeconds(30),
            errorNumbersToAdd: null)
        // Every event read Includes several collections (Tags, Region, Sources->Authors). As one
        // SQL query, that returns a row per combination, repeating the event's columns (and the
        // joined image bytes) in each row; with a multi-MB image that made reads take 15-45 s on
        // the Basic tier. Split queries load each collection separately, so the image is read
        // once per event. Queries using Take/Skip need a deterministic OrderBy so every split
        // query sees the same parent rows (see GetFirst100).
        .UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery));
});

builder.Services.AddAccounts(builder.Environment, builder.Configuration);
builder.Services.AddRequestLimits();

// Enable CORS (which is useful...how?)
builder.Services.AddCors(corsOptions =>
{
    corsOptions.AddPolicy(name: "AllowOrigin", policy =>
    {
        policy.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader();
    });
});

// JSON Serializer
builder.Services.AddControllersWithViews()
    .AddNewtonsoftJson(jsonOptions => jsonOptions.SerializerSettings.ReferenceLoopHandling = Newtonsoft.Json.ReferenceLoopHandling.Ignore)
    .AddNewtonsoftJson(jsonOptions => jsonOptions.SerializerSettings.ContractResolver = new DefaultContractResolver());

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// Pre-opens a SQL connection during app boot so the first user request doesn't pay
// the cold-handshake cost. See DbWarmupService.cs for details.
builder.Services.AddHostedService<DbWarmupService>();
 
var app = builder.Build();
app.UseCors(corsPolicyBuilder =>
{
    corsPolicyBuilder.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader();
});

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
    //app.UseExceptionHandler("/Error");
    //// The default HSTS value is 30 days. You may want to change this for production scenarios, see https://aka.ms/aspnetcore-hsts.
    //app.UseHsts();
}

app.UseHttpsRedirection();
app.UseRateLimiter();
app.UseAuthentication();
app.UseCurrentLoginsOnly();
app.UseAuthorization();

var photosPath = Path.Combine(Directory.GetCurrentDirectory(), "Photos");
Directory.CreateDirectory(photosPath); // no-op if already exists
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(photosPath),
    RequestPath = "/Photos"
});

app.MapControllers();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<HistoryProjectDbContext>();
    // The tests run with an in-memory database, which has no migrations.
    if ((app.Environment.IsDevelopment() || app.Environment.IsTesting()) && db.Database.IsRelational())
    {
        db.Database.Migrate();
    }

    // Before anything uses the login keys, because they are cached once read.
    await scope.ServiceProvider.GetRequiredService<SecretUpgrade>().RunAsync();

    if (app.Environment.IsDevelopment())
    {
        SeedLocalDbTestData.Initialize(db);
        await scope.ServiceProvider.GetRequiredService<AccountCreator>().EnsureDevAccountAsync();
    }
    if (app.Environment.IsTesting())
    {
        await scope.ServiceProvider.GetRequiredService<AccountCreator>()
            .EnsureLiveTestAccountAsync(app.Configuration["Account:E2EPassword"]);
    }
}

app.Run();
