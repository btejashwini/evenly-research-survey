// Helpers for the respondent's name, captured on the welcome screen.

/** Trims leading and trailing whitespace. */
export const cleanName = (raw: string): string => raw.trim();

/** A name is valid when it is not empty or whitespace-only. */
export const isValidName = (raw: string): boolean => cleanName(raw).length > 0;

/** First word of the name, used for the greeting ("Teju Sharma" → "Teju"). */
export const firstName = (raw: string): string => cleanName(raw).split(/\s+/)[0] ?? '';

export const greeting = (raw: string): string => `Welcome, ${firstName(raw)}!`;
