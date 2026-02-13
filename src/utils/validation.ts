/**
 * Validation utilities for the widget editor
 */

/**
 * Validates a URL with optional domain requirement
 * @param url The URL to validate
 * @param requiredDomain Optional domain that must be included in the URL
 * @returns boolean indicating if the URL is valid
 */
export const validateUrl = (url: string, requiredDomain?: string): boolean => {
  if (!url) return false;
  
  try {
    const urlObj = new URL(url);
    if (requiredDomain) {
      return urlObj.hostname.includes(requiredDomain);
    }
    return true;
  } catch {
    return false;
  }
};

/**
 * Validates a Calendly URL
 * @param url The URL to validate
 * @returns boolean indicating if the URL is a valid Calendly URL
 */
export const validateCalendlyUrl = (url: string): boolean => {
  return validateUrl(url, 'calendly.com');
};

/**
 * Validates an email address
 * @param email The email to validate
 * @returns boolean indicating if the email is valid
 */
export const validateEmail = (email: string): boolean => {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
};

/**
 * Validates a phone number
 * @param phone The phone number to validate
 * @returns boolean indicating if the phone number is valid
 */
export const validatePhoneNumber = (phone: string): boolean => {
  const re = /^\+?[0-9]{10,15}$/;
  return re.test(phone);
};

/**
 * Validates CSS syntax
 * @param css The CSS string to validate
 * @returns An object with isValid and error properties
 */
export const validateCss = (css: string): { isValid: boolean; error: string | null } => {
  if (!css.trim()) {
    return { isValid: true, error: null };
  }
  
  // Basic CSS validation - check for matching braces
  const openBraces = (css.match(/{/g) || []).length;
  const closeBraces = (css.match(/}/g) || []).length;
  
  if (openBraces !== closeBraces) {
    return { 
      isValid: false, 
      error: "CSS has unmatched braces. Check that each '{' has a matching '}'." 
    };
  }
  
  if (openBraces === 0) {
    return { 
      isValid: false, 
      error: "CSS must include at least one rule with curly braces {}." 
    };
  }
  
  return { isValid: true, error: null };
};
