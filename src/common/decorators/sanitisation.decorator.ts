import { Transform, TransformFnParams } from 'class-transformer';
import DOMPurify from 'isomorphic-dompurify';
import path from 'path';

/**
 * Core String Sanitisation Decorators
 */

/**
 * Trims leading and trailing whitespace from string values
 * Handles null, undefined, and non-string values gracefully
 */
export function Trim(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      return value.trim();
    }
    return value;
  });
}

/**
 * Converts string values to lowercase
 * Handles null, undefined, and non-string values gracefully
 */
export function ToLowerCase(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      return value.toLowerCase();
    }
    return value;
  });
}

/**
 * Converts string values to uppercase
 * Handles null, undefined, and non-string values gracefully
 */
export function ToUpperCase(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      return value.toUpperCase();
    }
    return value;
  });
}

/**
 * Security Sanitisation Decorators
 */

/**
 * Strips HTML tags from string values using DOMPurify
 * Removes all HTML tags while preserving text content
 */
export function StripHtml(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      return DOMPurify.sanitize(value, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
    }
    return value;
  });
}

/**
 * Escapes HTML entities in string values
 * Converts < > & " ' to their HTML entity equivalents
 */
export function EscapeHtml(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;');
    }
    return value;
  });
}

/**
 * Strips script tags and event handlers from HTML content
 * More permissive than StripHtml - allows safe HTML but removes dangerous elements
 */
export function StripScripts(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      return DOMPurify.sanitize(value, {
        ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'u', 'i', 'b', 'span', 'div'],
        ALLOWED_ATTR: ['class'],
        FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed'],
        FORBID_ATTR: ['onclick', 'onload', 'onerror', 'onmouseover', 'onfocus'],
      });
    }
    return value;
  });
}

/**
 * Data Normalisation Decorators
 */

/**
 * Normalises email addresses to lowercase and trims whitespace
 * Standardises email format for consistent storage and comparison
 */
export function NormaliseEmail(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      return value.trim().toLowerCase();
    }
    return value;
  });
}

/**
 * Normalises whitespace by collapsing multiple spaces to single space
 * Also trims leading and trailing whitespace
 */
export function NormaliseWhitespace(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      return value.trim().replace(/\s+/g, ' ');
    }
    return value;
  });
}

/**
 * Sanitises filenames for safe storage
 * Removes path separators and dangerous characters
 */
export function SanitiseFilename(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      // Remove path separators and dangerous characters
      const sanitised = value
        .replace(/[<>:"/\\|?*]/g, '') // Remove Windows/Unix forbidden chars
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001F\u0080-\u009F]/g, '') // Remove control characters
        .replace(/^\.+/, '') // Remove leading dots
        .trim();

      // Ensure filename isn't empty and doesn't exceed reasonable length
      if (sanitised.length === 0) {
        return 'unnamed';
      }

      return sanitised.substring(0, 255); // Limit to 255 chars
    }
    return value;
  });
}

/**
 * Data Type Transform Decorators
 */

/**
 * Converts string numbers to actual number values
 * Handles integer and float conversion, returns original value if not numeric
 */
export function ParseNumbers(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value);
      return !isNaN(parsed) ? parsed : value;
    }
    return value;
  });
}

/**
 * Converts string booleans to actual boolean values
 * Recognises 'true', 'false', '1', '0', 'yes', 'no' (case insensitive)
 */
export function ParseBoolean(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      const lowerValue = value.toLowerCase().trim();
      if (lowerValue === 'true' || lowerValue === '1' || lowerValue === 'yes') {
        return true;
      }
      if (lowerValue === 'false' || lowerValue === '0' || lowerValue === 'no') {
        return false;
      }
    }
    return value;
  });
}

/**
 * Converts comma-separated strings to arrays
 * Trims each element and filters out empty strings
 */
export function ParseArray(
  options: { separator?: string; trimElements?: boolean } = {},
): PropertyDecorator {
  const { separator = ',', trimElements = true } = options;

  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      const elements = value.split(separator);
      if (trimElements) {
        return elements.map(el => el.trim()).filter(el => el.length > 0);
      }
      return elements.filter(el => el.length > 0);
    }
    return value;
  });
}

/**
 * Security-Focused Transform Decorators
 */

/**
 * Normalises file paths to prevent directory traversal attacks
 * Resolves relative paths and ensures they don't escape intended directory
 */
export function NormalisePath(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      // Remove dangerous path components
      const cleaned = value
        .replace(/\.\./g, '') // Remove parent directory references
        .replace(/\/+/g, '/') // Collapse multiple slashes
        .replace(/^\//, '') // Remove leading slash
        .trim();

      // Resolve any remaining relative components safely
      try {
        const normalised = path.normalize(cleaned);
        // Ensure the path doesn't start with .. after normalisation
        if (normalised.startsWith('../') || normalised.startsWith('..\\')) {
          return '';
        }
        return normalised;
      } catch {
        return '';
      }
    }
    return value;
  });
}

/**
 * Sanitises search query strings to prevent injection attacks
 * Removes SQL injection patterns and XSS attempts while preserving search functionality
 */
export function SanitiseSearchQuery(): PropertyDecorator {
  return Transform(({ value }: TransformFnParams): unknown => {
    if (typeof value === 'string') {
      // Remove SQL injection patterns
      const sqlPatterns = [
        /(['";]|--|\/\*|\*\/)/gi, // SQL comment and string delimiters
        /(union|select|insert|update|delete|drop|create|alter|exec|execute)/gi, // SQL keywords
        /(script|javascript|vbscript|onclick|onload|onerror)/gi, // XSS patterns
      ];

      let sanitised = value;
      sqlPatterns.forEach(pattern => {
        sanitised = sanitised.replace(pattern, '');
      });

      // Normalise whitespace and trim
      return sanitised.trim().replace(/\s+/g, ' ');
    }
    return value;
  });
}
