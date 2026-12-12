/**
 * Password rules shared by the server (which enforces them) and the forms (which
 * show them while typing). No imports, so it is safe in browser code.
 */

// A short list of the passwords attackers try first. Length and this check matter
// more than forced symbol rules (NIST SP 800-63B).
export const COMMON_PASSWORDS = new Set([
  "password1", "password12", "password123", "password1234", "passw0rd", "p@ssw0rd", "qwerty123", "qwerty1234", "abc12345",
  "abcd1234", "1q2w3e4r", "1qaz2wsx", "12345678a", "a1234567", "a12345678", "iloveyou1", "welcome1", "welcome123",
  "admin123", "admin1234", "letmein1", "letmein123", "pakistan1", "pakistan123", "pakistan786", "lahore123", "karachi123",
  "islamabad1", "allah786", "bismillah786", "monkey123", "dragon123", "football1", "cricket123", "sunshine1", "princess1",
  "changeme1", "test1234", "temp1234", "qazwsx123", "zaq12wsx", "asdf1234", "asdfgh123", "computer1", "master123",
]);

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export type PasswordCheck = {
  longEnough: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
  /** One of the passwords attackers try first. */
  common: boolean;
  /** Contains the name part of the account's email address. */
  containsEmail: boolean;
  /** Passes every rule the server enforces. */
  acceptable: boolean;
  /** 0 (not acceptable) to 4 (very strong). A guide for the meter, not a rule. */
  score: 0 | 1 | 2 | 3 | 4;
};

export function checkPassword(password: string, email = ""): PasswordCheck {
  const lower = password.toLowerCase();
  const emailName = email.split("@")[0]?.trim().toLowerCase() ?? "";
  const longEnough = password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const common = COMMON_PASSWORDS.has(lower);
  const containsEmail = emailName.length >= 4 && lower.includes(emailName);
  const acceptable = longEnough && hasLetter && hasNumber && !common && !containsEmail;

  let score = 0;
  if (acceptable) {
    const variety = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z0-9]/].filter((pattern) => pattern.test(password)).length;
    const repetitive = new Set(lower).size < Math.min(6, password.length / 2);
    score = 1;
    if (password.length >= 10 && variety >= 3) score = 2;
    if (password.length >= 12 && variety >= 3) score = 3;
    if (password.length >= 16 || (password.length >= 14 && variety === 4)) score = 4;
    // Length made of a few repeated characters is not strength.
    if (repetitive) score = 1;
  }
  return { longEnough, hasLetter, hasNumber, common, containsEmail, acceptable, score: score as PasswordCheck["score"] };
}
