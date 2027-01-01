-- Deletes EVERY event from the TEST database. This can't be undone.
-- Azure portal > SQL database HistoryProjectDb-Test > Query editor. Paste all of it and run.
-- On any other database, production included, it stops with an error and deletes nothing.
-- Accounts, sign-in data and unfinished drafts are kept.
-- The nightly tests recreate their six "E2E" events on their next run.
-- A new table that belongs to events has to be added here.
SET XACT_ABORT ON;
SET NOCOUNT ON;

IF DB_NAME() = N'HistoryProjectDb-Test'
BEGIN
    BEGIN TRANSACTION;

    DELETE FROM Citations;
    DELETE FROM SourceCreators;
    DELETE FROM SourceRecords;
    DELETE FROM SourceAuthors;
    DELETE FROM Sources;
    DELETE FROM EventTag;
    UPDATE Locations SET EventId = NULL WHERE EventId IS NOT NULL;
    DELETE FROM Events;
    DELETE FROM Locations;
    DELETE FROM Images;
    DELETE FROM Tags;

    COMMIT TRANSACTION;

    SELECT DB_NAME() AS [Database],
        (SELECT COUNT(*) FROM Events) AS EventsLeft,
        (SELECT COUNT(*) FROM AspNetUsers) AS AccountsKept;
END
ELSE
    THROW 50000, 'This is not HistoryProjectDb-Test. Nothing was deleted.', 1;
