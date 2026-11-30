// The kinds of files that hold guests' details and that the site never shows to guests: spreadsheets,
// documents and archives, saved mail and contact cards, and copies of a database. The privacy check
// (check-private.mjs) stops a build on them, and the local test (check-dev.mjs) leaves them out of the copy
// it makes in the system's temporary folder, so one list keeps the two from drifting apart.

export const SPREADSHEET = /\.(csv|tsv|xls|xlsx|xlsm|xlsb|xlt|xltx|xltm|numbers|ods|ots|fods)$/i;
export const DOCUMENT = /\.(pdf|doc|docx|docm|dot|dotx|dotm|pages|odt|ott|fodt|rtf|ppt|pptx|pptm|pps|ppsx|pot|potx|key|odp|fodp|zip|7z|rar|gz|tgz|tar|bz2|xz)$/i;
export const MAIL = /\.(msg|eml|mbox|vcf)$/i;
// A copy of the site's database, like one made with wrangler d1 export, holds every guest's name and reply and
// the key that signs their personal links.
export const DATABASE = /\.(sql|sqlite3?|db|db3|db-journal|db-wal|db-shm|sqlite-journal|sqlite-wal|sqlite-shm)$/i;

/** Whether a file's name is one of the kinds above. */
export const personalFile = (path) => [SPREADSHEET, DOCUMENT, MAIL, DATABASE].some((kind) => kind.test(path));
