using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace WebAPI.Migrations
{
    /// <inheritdoc />
    public partial class CitationLinks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Link",
                table: "Citations",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "SupportedBy");

            // What sources cite so far is what they studied (claudePlans/18). In EXEC because the
            // production script runs as one batch, which can't name a column that it adds.
            migrationBuilder.Sql("""
                EXEC(N'UPDATE c SET Link = ''DrawsOn''
                FROM Citations c JOIN Events e ON e.Id = c.EventRevisionId
                WHERE e.EventIsCreationOfSource = 1')
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Link",
                table: "Citations");
        }
    }
}
