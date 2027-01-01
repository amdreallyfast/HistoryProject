using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace WebAPI.Migrations
{
    /// <inheritdoc />
    public partial class SourceRecords : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_SourceCreators_Events_EventRevisionId",
                table: "SourceCreators");

            migrationBuilder.AlterColumn<string>(
                name: "Title",
                table: "Events",
                type: "nvarchar(256)",
                maxLength: 256,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "nvarchar(128)",
                oldMaxLength: 128);

            migrationBuilder.CreateTable(
                name: "SourceRecords",
                columns: table => new
                {
                    EventRevisionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    Kind = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: true),
                    ISBN = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: true),
                    NoIsbnAvailable = table.Column<bool>(type: "bit", nullable: false),
                    CheckAt = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SourceRecords", x => x.EventRevisionId);
                    table.ForeignKey(
                        name: "FK_SourceRecords_Events_EventRevisionId",
                        column: x => x.EventRevisionId,
                        principalTable: "Events",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            // Every revision of every source gets its record (claudePlans/18). The title is the X of
            // 'Publication of "X"', or else the event's own title. Only an ISBN tells the kind;
            // the others get theirs at their next edit. Events.ISBN and NoIsbnAvailable stay for
            // one release, unused.
            migrationBuilder.Sql("""
                INSERT INTO SourceRecords (EventRevisionId, Title, Kind, ISBN, NoIsbnAvailable)
                SELECT Id,
                    CASE WHEN Title LIKE 'Publication of "_%"' THEN SUBSTRING(Title, 17, LEN(Title) - 17) ELSE Title END,
                    CASE WHEN ISBN IS NOT NULL THEN 'Modern' END,
                    ISBN, NoIsbnAvailable
                FROM Events
                WHERE EventIsCreationOfSource = 1
                """);

            migrationBuilder.AddForeignKey(
                name: "FK_SourceCreators_SourceRecords_EventRevisionId",
                table: "SourceCreators",
                column: "EventRevisionId",
                principalTable: "SourceRecords",
                principalColumn: "EventRevisionId",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_SourceCreators_SourceRecords_EventRevisionId",
                table: "SourceCreators");

            // What was entered since. Kinds, "where to check it" and the sources' own titles are lost.
            migrationBuilder.Sql("""
                UPDATE e SET ISBN = s.ISBN, NoIsbnAvailable = s.NoIsbnAvailable
                FROM Events e JOIN SourceRecords s ON s.EventRevisionId = e.Id
                """);
            migrationBuilder.Sql("UPDATE Events SET Title = LEFT(Title, 128) WHERE LEN(Title) > 128");

            migrationBuilder.DropTable(
                name: "SourceRecords");

            migrationBuilder.AlterColumn<string>(
                name: "Title",
                table: "Events",
                type: "nvarchar(128)",
                maxLength: 128,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "nvarchar(256)",
                oldMaxLength: 256);

            migrationBuilder.AddForeignKey(
                name: "FK_SourceCreators_Events_EventRevisionId",
                table: "SourceCreators",
                column: "EventRevisionId",
                principalTable: "Events",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }
    }
}
