export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Connect HR";

/** Monthly membership prices in PKR. Payment is collected outside the app and confirmed by an administrator. */
export const PLAN_PRICES = {
  CANDIDATE_PRO: 1499,
  EMPLOYER_GROWTH: 9999,
} as const;

export const FREE_APPLICATION_LIMIT = 3;
export const FREE_ACTIVE_JOB_LIMIT = 1;
export const GROWTH_ACTIVE_JOB_LIMIT = 5;
/** Screening questions per job. Checked when the questions are saved, not afterwards. */
export const FREE_QUESTION_LIMIT = 3;
export const GROWTH_QUESTION_LIMIT = 10;

/** Memberships and job listings both run for 30 days. */
export const MEMBERSHIP_DAYS = 30;
export const JOB_LISTING_DAYS = 30;
/** A member may request a renewal this many days before their membership ends. */
export const RENEWAL_WINDOW_DAYS = 7;

export const PAGE_SIZE = 12;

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
  EMPLOYER_GROWTH: {
    plan: "EMPLOYER_GROWTH",
    role: "EMPLOYER",
    audience: "For employers",
    name: "Employer Growth",
    price: PLAN_PRICES.EMPLOYER_GROWTH,
    description: "Hire for more roles at once, search candidates who have shared their profiles, and invite them to apply.",
    benefits: [
      `Up to ${GROWTH_ACTIVE_JOB_LIMIT} active job listings`,
      `Up to ${GROWTH_QUESTION_LIMIT} screening questions per job, with automatic rejection on knockout answers`,
      "Filter applicants by skills, experience, screening answers and rating, and update them in bulk",
      "Search candidate profiles shared with employers",
      "Invite candidates you find to apply to your jobs",
    ],
    freeName: "Employer Free",
    freeBenefits: [
      "Private notes and star ratings on every applicant",
      `${FREE_ACTIVE_JOB_LIMIT} active job listing at a time`,
      `Up to ${FREE_QUESTION_LIMIT} screening questions per job, with knockout answers flagged for you`,
    ],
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

export const TIME_ZONE = "Asia/Karachi";

/** Public contact address for support, privacy and security requests. Set NEXT_PUBLIC_SUPPORT_EMAIL in production. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "";
/** The legal name of the business that operates the platform. Set NEXT_PUBLIC_LEGAL_ENTITY in production. */
export const LEGAL_ENTITY = process.env.NEXT_PUBLIC_LEGAL_ENTITY || APP_NAME;
/** Shown on the legal pages. Update whenever the Terms or Privacy Policy change. */
export const LEGAL_LAST_UPDATED = "23 November 2026";
export const MINIMUM_AGE = 18;
