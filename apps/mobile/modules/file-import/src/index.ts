import { requireOptionalNativeModule } from "expo";

interface FileImportModule {
  /** Opens the phone's own file picker. Answers with the chosen file's address, or null when nothing was chosen. */
  pick(): Promise<string | null>;
  /**
   * Reads the CSV and JSON files that could hold saved places: the file itself, or those inside a ZIP. Everything else in
   * the ZIP is passed over unread. Nothing is copied or sent.
   */
  read(uri: string): Promise<{ path: string; text: string }[]>;
}

// Android only for now; elsewhere `fileImport` is null and the app doesn't offer the import.
export const fileImport = requireOptionalNativeModule<FileImportModule>("FileImport");

const TYPES = new Set(["application/zip", "application/x-zip-compressed", "text/csv", "text/comma-separated-values", "application/json", "application/geo+json"]);
/** Whether something shared to TripOS is a file this module reads, and not a picture or a video. */
export const isImportType = (mime: string | null | undefined) => !!mime && TYPES.has(mime.toLowerCase());
