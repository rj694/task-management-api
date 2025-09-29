/**
 * String similarity utilities for providing helpful suggestions
 * when users submit incorrect field names in API requests
 */

/**
 * Calculate the Levenshtein distance between two strings
 * This algorithm measures the minimum number of single-character edits
 * (insertions, deletions, or substitutions) required to change one string into another
 *
 * @param str1 - First string to compare
 * @param str2 - Second string to compare
 * @returns The Levenshtein distance between the two strings
 */
export function calculateLevenshteinDistance(
  str1: string,
  str2: string,
): number {
  const m = str1.length;
  const n = str2.length;

  // Create a 2D array for dynamic programming
  const dp: number[][] = Array(m + 1)
    .fill(null)
    .map(() => Array(n + 1).fill(0) as number[]);

  // Initialise base cases
  // Note: Array access is safe here as dp is guaranteed to have m+1 rows and n+1 columns
  for (let i = 0; i <= m; i++) {
    dp[i]![0] = i;
  }
  for (let j = 0; j <= n; j++) {
    dp[0]![j] = j;
  }

  // Fill the dp table
  // Note: All array accesses are mathematically safe within the algorithm bounds
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (str1[i - 1] === str2[j - 1]) {
        dp[i]![j] = dp[i - 1]![j - 1]!;
      } else {
        dp[i]![j] = Math.min(
          dp[i - 1]![j]! + 1, // Deletion
          dp[i]![j - 1]! + 1, // Insertion
          dp[i - 1]![j - 1]! + 1, // Substitution
        );
      }
    }
  }

  // Return the final result - access is guaranteed safe by algorithm design
  return dp[m]![n]!;
}

/**
 * Find the most similar string from a list of valid strings
 *
 * @param input - The input string to match
 * @param validStrings - Array of valid strings to compare against
 * @param maxDistance - Maximum Levenshtein distance to consider a match (default: 3)
 * @returns The most similar string, or undefined if no close match is found
 */
export function findMostSimilarString(
  input: string,
  validStrings: string[],
  maxDistance = 3,
): string | undefined {
  let minDistance = Infinity;
  let mostSimilar: string | undefined;

  // Convert input to lowercase for case-insensitive comparison
  const normalizedInput = input.toLowerCase();

  for (const validString of validStrings) {
    const normalizedValid = validString.toLowerCase();
    const distance = calculateLevenshteinDistance(
      normalizedInput,
      normalizedValid,
    );

    if (distance < minDistance && distance <= maxDistance) {
      minDistance = distance;
      mostSimilar = validString;
    }
  }

  return mostSimilar;
}

/**
 * Get suggestions for multiple incorrect field names
 *
 * @param incorrectFields - Array of incorrect field names
 * @param validFields - Array of valid field names
 * @returns Map of incorrect field names to their suggested corrections
 */
export function getSuggestions(
  incorrectFields: string[],
  validFields: string[],
): Map<string, string | undefined> {
  const suggestions = new Map<string, string | undefined>();

  for (const field of incorrectFields) {
    const suggestion = findMostSimilarString(field, validFields);
    suggestions.set(field, suggestion);
  }

  return suggestions;
}

/**
 * Common field name mappings for frequently confused fields
 * This helps provide instant suggestions for known patterns
 */
export const COMMON_FIELD_MAPPINGS: Record<string, string> = {
  // Name fields
  fullName: 'name',
  full_name: 'name',
  displayName: 'name',
  display_name: 'name',

  // Task fields
  taskTitle: 'title',
  task_title: 'title',
  taskName: 'title',
  task_name: 'title',

  // Batch operations
  tasks: 'items',
  data: 'items',
  records: 'items',
  entries: 'items',

  // Date fields
  startDate: 'startsAt',
  start_date: 'startsAt',
  endDate: 'endsAt',
  end_date: 'endsAt',
  beginDate: 'startsAt',
  begin_date: 'startsAt',

  // Recurrence fields
  frequency: 'recurrenceType',
  recurrence: 'recurrenceType',
  pattern: 'recurrenceType',

  // Priority fields
  priorityLevel: 'priority',
  priority_level: 'priority',
  importance: 'priority',

  // Status fields
  taskStatus: 'status',
  task_status: 'status',
  state: 'status',

  // Assignment fields
  assignee: 'assigneeId',
  assigned_to: 'assigneeId',
  assignedTo: 'assigneeId',
  userId: 'assigneeId',
  user_id: 'assigneeId',

  // Dependency fields
  dependencies: 'dependencyIds',
  dependsOn: 'dependencyIds',
  depends_on: 'dependencyIds',
  prerequisite: 'dependencyIds',
  prerequisites: 'dependencyIds',
};

/**
 * Get a suggestion for a field name, checking common mappings first
 * then falling back to Levenshtein distance
 *
 * @param incorrectField - The incorrect field name
 * @param validFields - Array of valid field names
 * @returns Suggested field name or undefined
 */
export function getFieldSuggestion(
  incorrectField: string,
  validFields: string[],
): string | undefined {
  // Check common mappings first for instant suggestions
  const commonMapping = COMMON_FIELD_MAPPINGS[incorrectField];
  if (commonMapping && validFields.includes(commonMapping)) {
    return commonMapping;
  }

  // Fall back to Levenshtein distance
  return findMostSimilarString(incorrectField, validFields);
}
