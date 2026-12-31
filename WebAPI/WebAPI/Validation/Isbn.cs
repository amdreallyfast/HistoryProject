namespace WebAPI.Validation
{
    // Must agree with npmfrontend/src/isbn/isbn.js. Both are tested against
    // npmfrontend/tests/fixtures/isbnContract.json.
    public static class Isbn
    {
        // Without the spaces and hyphens people type between the groups.
        public static string Normalize(string? isbn)
            => (isbn ?? "").Replace("-", "").Replace(" ", "").ToUpperInvariant();

        // 13 digits starting 978 or 979, or the older 10 characters (the last may be X), with a
        // correct check digit. This catches typos; it doesn't mean that such a book exists.
        public static bool IsValid(string? isbn)
        {
            var s = Normalize(isbn);
            if (s.Length == 13)
            {
                if (!s.All(char.IsAsciiDigit) || !(s.StartsWith("978") || s.StartsWith("979"))) return false;
                return s.Select((c, i) => (c - '0') * (i % 2 == 0 ? 1 : 3)).Sum() % 10 == 0;
            }
            if (s.Length == 10)
            {
                if (!s[..9].All(char.IsAsciiDigit) || !(char.IsAsciiDigit(s[9]) || s[9] == 'X')) return false;
                return s.Select((c, i) => (c == 'X' ? 10 : c - '0') * (10 - i)).Sum() % 11 == 0;
            }
            return false;
        }
    }
}
