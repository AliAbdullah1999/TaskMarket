export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Connect HR";

/** Yearly plan prices in PKR. */
export const PLAN_PRICES = {
  CANDIDATE_PRO: 1499,
  EMPLOYER_BASIC: 1500,
  EMPLOYER_GROWTH: 5000,
  EMPLOYER_BUSINESS: 10000,
} as const;

/** Standard service fee in PKR an employer pays to see one worker's contact details, by the worker's category. */
export const UNLOCK_FEES = {
  DAILY_WAGE: 100,
  SALARIED: 15000,
} as const;

export type WorkType = keyof typeof UNLOCK_FEES;
export const WORK_TYPES = ["DAILY_WAGE", "SALARIED"] as const;

/** Employer plans from lowest to highest. EMPLOYER_GROWTH is the middle plan, shown as "Pro". */
export const EMPLOYER_PLAN_ORDER = ["EMPLOYER_BASIC", "EMPLOYER_GROWTH", "EMPLOYER_BUSINESS"] as const;
export type EmployerPlan = (typeof EMPLOYER_PLAN_ORDER)[number];

export function isEmployerPlanKey(plan: string): plan is EmployerPlan {
  return (EMPLOYER_PLAN_ORDER as readonly string[]).includes(plan);
}

/**
 * What each employer plan opens: which worker categories it can search and unlock, and
 * the service fee per worker in each category. The server reads fees from here only.
 */
export const EMPLOYER_PLAN_ACCESS: Record<EmployerPlan, { workTypes: readonly WorkType[]; fees: Record<WorkType, number> }> = {
  EMPLOYER_BASIC: { workTypes: ["DAILY_WAGE"], fees: { DAILY_WAGE: UNLOCK_FEES.DAILY_WAGE, SALARIED: UNLOCK_FEES.SALARIED } },
  EMPLOYER_GROWTH: { workTypes: ["DAILY_WAGE", "SALARIED"], fees: { DAILY_WAGE: UNLOCK_FEES.DAILY_WAGE, SALARIED: UNLOCK_FEES.SALARIED } },
  EMPLOYER_BUSINESS: { workTypes: ["DAILY_WAGE", "SALARIED"], fees: { DAILY_WAGE: UNLOCK_FEES.DAILY_WAGE, SALARIED: 10000 } },
};

export const FREE_APPLICATION_LIMIT = 3;
export const FREE_ACTIVE_JOB_LIMIT = 1;
export const GROWTH_ACTIVE_JOB_LIMIT = 5;
/** Screening questions per job. Checked when the questions are saved, not afterwards. */
export const FREE_QUESTION_LIMIT = 3;
export const GROWTH_QUESTION_LIMIT = 10;

/** A plan runs for one year. */
export const MEMBERSHIP_DAYS = 365;
/** How the plan period is written for people. */
export const MEMBERSHIP_PERIOD = "year";
export const JOB_LISTING_DAYS = 30;
/** A member may request a renewal this many days before their membership ends. */
export const RENEWAL_WINDOW_DAYS = 7;

export const PAGE_SIZE = 12;

const fee = (amount: number) => `PKR ${amount.toLocaleString("en-PK")}`;

/** The plan catalogue. Benefits listed here are the only ones the app implements. */
export const PLANS = {
  CANDIDATE_PRO: {
    plan: "CANDIDATE_PRO",
    role: "CANDIDATE",
    audience: "For candidates",
    name: "Candidate Pro",
    price: PLAN_PRICES.CANDIDATE_PRO,
    description: "Apply to as many roles as you like, without the free monthly cap.",
    benefits: ["Unlimited job applications while your membership is active"],
    freeName: "Candidate Free",
    freeBenefits: [`Up to ${FREE_APPLICATION_LIMIT} job applications per calendar month`],
  },
  EMPLOYER_BASIC: {
    plan: "EMPLOYER_BASIC",
    role: "EMPLOYER",
    audience: "For daily-wage and task work",
    name: "Basic",
    price: PLAN_PRICES.EMPLOYER_BASIC,
    description: "Find daily-wage and task workers: labour, helpers, drivers, electricians, plumbers and other trades.",
    benefits: [
      "Search daily-wage and task workers by skill, city and experience",
      "See each worker's technical profile: skills, experience and summary",
      `Unlock a daily-wage worker's contact details for ${fee(EMPLOYER_PLAN_ACCESS.EMPLOYER_BASIC.fees.DAILY_WAGE)}`,
      "Unlocked contacts stay in your account",
    ],
    freeName: "No plan",
    freeBenefits: ["A plan is needed to search workers and unlock contacts"],
  },
  EMPLOYER_GROWTH: {
    plan: "EMPLOYER_GROWTH",
    role: "EMPLOYER",
    audience: "For hiring staff too",
    name: "Pro",
    price: PLAN_PRICES.EMPLOYER_GROWTH,
    description: "Everything in Basic, plus salaried workers for regular, long-term jobs.",
    benefits: [
      "Search daily-wage workers and salaried workers",
      `Unlock a daily-wage worker's contact details for ${fee(EMPLOYER_PLAN_ACCESS.EMPLOYER_GROWTH.fees.DAILY_WAGE)}`,
      `Unlock a salaried worker's contact details for ${fee(EMPLOYER_PLAN_ACCESS.EMPLOYER_GROWTH.fees.SALARIED)}`,
      "Unlocked contacts stay in your account, with the worker's CV when they have added one",
    ],
    freeName: "No plan",
    freeBenefits: ["A plan is needed to search workers and unlock contacts"],
  },
  EMPLOYER_BUSINESS: {
    plan: "EMPLOYER_BUSINESS",
    role: "EMPLOYER",
    audience: "For companies that hire often",
    name: "Business",
    price: PLAN_PRICES.EMPLOYER_BUSINESS,
    description: "Everything in Pro, with a lower service fee on every salaried hire.",
    benefits: [
      "Search daily-wage workers and salaried workers",
      `Unlock a daily-wage worker's contact details for ${fee(EMPLOYER_PLAN_ACCESS.EMPLOYER_BUSINESS.fees.DAILY_WAGE)}`,
      `Unlock a salaried worker's contact details for ${fee(EMPLOYER_PLAN_ACCESS.EMPLOYER_BUSINESS.fees.SALARIED)} instead of ${fee(UNLOCK_FEES.SALARIED)}`,
      "Unlocked contacts stay in your account, with the worker's CV when they have added one",
    ],
    freeName: "No plan",
    freeBenefits: ["A plan is needed to search workers and unlock contacts"],
  },
} as const;

export type PlanKey = keyof typeof PLANS;

export const JOB_CATEGORIES = [
  "Administration",
  "Customer Service",
  "Design",
  "Education",
  "Engineering",
  "Finance",
  "Healthcare",
  "Human Resources",
  "Information Technology",
  "Marketing",
  "Sales",
  "Other",
] as const;

export const CITIES = [
  "Karachi",
  "Lahore",
  "Islamabad",
  "Rawalpindi",
  "Faisalabad",
  "Multan",
  "Peshawar",
  "Quetta",
  "Remote",
] as const;

/** Common trades and jobs, offered as examples and suggestions. Workers and employers can type anything. */
export const TRADE_EXAMPLES = [
  "Electrician",
  "Plumber",
  "Driver",
  "Painter",
  "Carpenter",
  "Welder",
  "Mason",
  "AC technician",
  "Cook",
  "Security guard",
  "Tailor",
  "Helper",
  "Accountant",
  "Office assistant",
  "Salesperson",
  "Supervisor",
] as const;

/** Languages a worker can list. A fixed list, so the search can match them exactly. */
export const LANGUAGES = ["Urdu", "English", "Punjabi", "Sindhi", "Pashto", "Balochi", "Saraiki", "Hindko", "Kashmiri", "Arabic"] as const;

export const SHIFTS = ["DAY", "EVENING", "NIGHT", "FLEXIBLE"] as const;
export const shiftLabels: Record<(typeof SHIFTS)[number], string> = { DAY: "Day", EVENING: "Evening", NIGHT: "Night", FLEXIBLE: "Flexible" };

export const AVAILABILITY_OPTIONS = ["AVAILABLE_NOW", "AVAILABLE_TOMORROW", "AVAILABLE_THIS_WEEK", "AVAILABLE_FROM_DATE", "CURRENTLY_WORKING", "NOT_AVAILABLE"] as const;
export type AvailabilityKey = (typeof AVAILABILITY_OPTIONS)[number];
export const availabilityLabels: Record<AvailabilityKey, string> = {
  AVAILABLE_NOW: "Available now",
  AVAILABLE_TOMORROW: "Available tomorrow",
  AVAILABLE_THIS_WEEK: "Available this week",
  AVAILABLE_FROM_DATE: "Available from a date",
  CURRENTLY_WORKING: "Currently working",
  NOT_AVAILABLE: "Not available",
};
/** The states in which a worker can start soon. Used by the "available" search filter and by saved-search alerts. */
export const AVAILABLE_SOON: readonly AvailabilityKey[] = ["AVAILABLE_NOW", "AVAILABLE_TOMORROW", "AVAILABLE_THIS_WEEK"];
/** A stated availability stops counting after this many days unless the worker sets a shorter time. */
export const AVAILABILITY_DEFAULT_DAYS = 14;
export const AVAILABILITY_MAX_DAYS = 60;

/** Lowest to highest; the order is what "at least" filters compare. */
export const EDUCATION_LEVELS = ["NONE", "PRIMARY", "MIDDLE", "MATRIC", "INTERMEDIATE", "DIPLOMA", "BACHELORS", "MASTERS", "DOCTORATE"] as const;
export type EducationKey = (typeof EDUCATION_LEVELS)[number];
export const educationLabels: Record<EducationKey, string> = {
  NONE: "No formal education",
  PRIMARY: "Primary (class 5)",
  MIDDLE: "Middle (class 8)",
  MATRIC: "Matric",
  INTERMEDIATE: "Intermediate",
  DIPLOMA: "Diploma or DAE",
  BACHELORS: "Bachelor's",
  MASTERS: "Master's",
  DOCTORATE: "Doctorate",
};

export const EMPLOYMENT_STATUSES = ["UNEMPLOYED", "EMPLOYED", "SELF_EMPLOYED", "STUDENT"] as const;
export const employmentStatusLabels: Record<(typeof EMPLOYMENT_STATUSES)[number], string> = { UNEMPLOYED: "Not working now", EMPLOYED: "Employed", SELF_EMPLOYED: "Self-employed", STUDENT: "Student" };
export const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "TEMPORARY"] as const;

function daysFromEnv(name: string, fallback: number, min: number, max: number) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

/**
 * A profile needs the worker's confirmation after this many days without a save or a
 * confirmation. Set PROFILE_RECONFIRM_DAYS between 30 and 90; other values are ignored.
 */
export function reconfirmDays() {
  return daysFromEnv("PROFILE_RECONFIRM_DAYS", 60, 30, 90);
}

/** Uploaded verification files and the CNIC number are deleted this many days after the decision. */
export function verificationRetentionDays() {
  return daysFromEnv("VERIFICATION_RETENTION_DAYS", 30, 1, 365);
}

/** How long a skill or experience verification counts before it must be renewed. */
export const SKILL_VERIFICATION_DAYS = 730;

export const TIME_ZONE = "Asia/Karachi";

/** Public contact address for support, privacy and security requests. Set NEXT_PUBLIC_SUPPORT_EMAIL in production. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "";
/** The legal name of the business that operates the platform. Set NEXT_PUBLIC_LEGAL_ENTITY in production. */
export const LEGAL_ENTITY = process.env.NEXT_PUBLIC_LEGAL_ENTITY || APP_NAME;
/** Shown on the legal pages. Update whenever the Terms or Privacy Policy change. */
export const LEGAL_LAST_UPDATED = "11 December 2026";
export const MINIMUM_AGE = 18;
