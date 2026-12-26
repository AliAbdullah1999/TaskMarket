import { PrismaClient, type HireType, type SubscriptionPlan } from "@prisma/client";
import { EMPLOYER_PLAN_ACCESS, PLAN_PRICES, type EmployerPlan } from "../lib/constants";
import { hashPassword } from "../lib/password";

const prisma = new PrismaClient();

const DEMO_PASSWORD = "password123";
const days = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

/**
 * Demo data for trying the product by hand: an administrator, employers in every plan
 * state, workers of both kinds across the cities, and contact unlocks in every state.
 *
 *   npm run prisma:seed              adds the demo accounts that are missing; nothing else is touched
 *   npm run prisma:seed -- --reset   wipes all application data first, then seeds
 */

type Worker = {
  name: string;
  email: string;
  phone: string;
  city: string;
  workType: HireType;
  headline: string;
  summary: string;
  skills: string[];
  years: number;
  /** False: the worker has hidden their profile, so no employer search finds it. */
  isPublic?: boolean;
  /** False: the worker has not entered the emailed code yet. */
  verified?: boolean;
};

const worker = (n: number, name: string, city: string, workType: HireType, headline: string, skills: string[], years: number, summary: string, extra: Partial<Worker> = {}): Worker => ({
  name,
  email: `worker${String(n).padStart(2, "0")}@demo.example`,
  phone: `0300555${String(1000 + n)}`,
  city,
  workType,
  headline,
  summary,
  skills,
  years,
  ...extra,
});

const WORKERS: Worker[] = [
  // Daily-wage and task workers
  worker(1, "Bilal Ahmed", "Karachi", "DAILY_WAGE", "Electrician for house and shop wiring", ["Electrician", "House wiring", "UPS installation", "Fault finding"], 8, "Wiring, distribution boards, UPS and generator changeover for homes and small shops."),
  worker(2, "Rashid Mehmood", "Karachi", "DAILY_WAGE", "Plumber, sanitary fitting and leak repair", ["Plumber", "Sanitary fitting", "Water motor", "Geyser repair"], 6, "Bathroom and kitchen fitting, water tanks, motors and leakage repair."),
  worker(3, "Imran Shah", "Lahore", "DAILY_WAGE", "Painter for interior and exterior work", ["Painter", "Wall putty", "Polish", "Texture paint"], 10, "Distemper, emulsion, polish and texture work. Brings own tools."),
  worker(4, "Shahid Iqbal", "Lahore", "DAILY_WAGE", "Carpenter for doors, cupboards and repairs", ["Carpenter", "Furniture repair", "Door fitting", "Kitchen cabinets"], 12, "Makes and repairs wooden doors, wardrobes and kitchen cabinets."),
  worker(5, "Naveed Akhtar", "Faisalabad", "DAILY_WAGE", "Welder, gates and grills", ["Welder", "Arc welding", "Gate fabrication", "Steel grills"], 9, "Fabricates and repairs gates, grills and steel frames on site."),
  worker(6, "Ghulam Mustafa", "Multan", "DAILY_WAGE", "Mason for brick and tile work", ["Mason", "Brick work", "Plaster", "Tile fixing"], 15, "Brick laying, plaster and floor and wall tiles for houses."),
  worker(7, "Asif Raza", "Islamabad", "DAILY_WAGE", "AC technician, installation and service", ["AC technician", "AC installation", "Gas refilling", "Split AC service"], 7, "Installs and services split and inverter air conditioners."),
  worker(8, "Tariq Jameel", "Rawalpindi", "DAILY_WAGE", "General labour and loading", ["Labour", "Loading", "Shifting", "Construction helper"], 5, "Loading, house shifting and helper work on construction sites."),
  worker(9, "Zubair Khan", "Peshawar", "DAILY_WAGE", "Electrician and solar panel installer", ["Electrician", "Solar installation", "Inverter", "House wiring"], 6, "Solar panel mounting, inverter setup and general electrical work."),
  worker(10, "Abdul Wahid", "Quetta", "DAILY_WAGE", "Plumber and pipe fitter", ["Plumber", "Pipe fitting", "Water tank", "Drainage"], 11, "Pipe fitting, drainage lines and water tank installation."),
  worker(11, "Saima Bibi", "Karachi", "DAILY_WAGE", "House cleaning by the day", ["Cleaning", "Housekeeping", "Laundry"], 4, "Day-rate house cleaning, laundry and ironing."),
  worker(12, "Kamran Ali", "Lahore", "DAILY_WAGE", "Tile and marble fixer", ["Tile fixing", "Marble", "Mason", "Floor polish"], 8, "Floor and wall tiles, marble laying and polish."),
  worker(13, "Yasir Hussain", "Islamabad", "DAILY_WAGE", "CCTV and network cabling", ["CCTV installation", "Network cabling", "Electrician"], 5, "CCTV cameras, DVR setup and network cabling for homes and offices."),
  worker(14, "Fahad Mirza", "Karachi", "DAILY_WAGE", "Car mechanic, on-call", ["Mechanic", "Car service", "Engine tuning", "Brake repair"], 9, "Tuning, brakes, suspension and general car repair at your place."),
  // Salaried workers
  worker(15, "Amina Siddiqui", "Karachi", "SALARIED", "Product designer with 4 years of fintech experience", ["Product Design", "Figma", "User Research", "Prototyping"], 4, "UX and product designer focused on accessible digital products, research and design systems.", { email: "amina@example.com" }),
  worker(16, "Usman Tariq", "Lahore", "SALARIED", "Company driver with LTV licence", ["Driver", "LTV licence", "City routes", "Vehicle care"], 10, "Office and family driving in Lahore, with a clean record and LTV licence."),
  worker(17, "Hira Baig", "Islamabad", "SALARIED", "Accountant, books and tax filing", ["Accountant", "QuickBooks", "Excel", "Sales tax returns"], 6, "Day-to-day books, payroll, bank reconciliation and FBR filings."),
  worker(18, "Noman Farooq", "Karachi", "SALARIED", "Cook for restaurants and homes", ["Cook", "Desi cuisine", "BBQ", "Chinese"], 9, "Pakistani, BBQ and Chinese dishes for restaurants and households."),
  worker(19, "Sadia Malik", "Lahore", "SALARIED", "Office administrator and receptionist", ["Office administration", "Reception", "MS Office", "Data entry"], 5, "Front desk, scheduling, records and office supplies."),
  worker(20, "Waqas Aslam", "Rawalpindi", "SALARIED", "Security guard, ex-army", ["Security guard", "Access control", "CCTV monitoring"], 14, "Retired serviceman with experience guarding offices and housing schemes."),
  worker(21, "Mariam Yousaf", "Remote", "SALARIED", "Frontend developer, React and TypeScript", ["React", "TypeScript", "JavaScript", "Tailwind CSS"], 3, "Builds responsive web interfaces and works well with designers."),
  worker(22, "Adeel Rauf", "Faisalabad", "SALARIED", "Textile machine operator", ["Machine operator", "Loom", "Quality check", "Maintenance"], 8, "Runs and maintains power looms and checks fabric quality."),
  worker(23, "Rabia Anwar", "Multan", "SALARIED", "Primary school teacher", ["Teaching", "English", "Mathematics", "Lesson planning"], 7, "Teaches English and mathematics to primary classes."),
  worker(24, "Junaid Sheikh", "Karachi", "SALARIED", "Sales officer, FMCG distribution", ["Sales", "FMCG", "Order booking", "Route planning"], 6, "Shop-to-shop order booking and distributor follow-up across Karachi."),
  worker(25, "Sana Javed", "Peshawar", "SALARIED", "Staff nurse", ["Nursing", "Patient care", "First aid", "Home care"], 5, "Registered nurse with ward and home-care experience."),
  worker(26, "Hassan Nawaz", "Islamabad", "SALARIED", "Electrician for building maintenance", ["Electrician", "Building maintenance", "Generator", "Panel wiring"], 11, "Full-time maintenance electrician for plazas and apartment buildings."),
  // Edge cases: these must not show up in an employer's search.
  worker(27, "Hidden Profile", "Lahore", "DAILY_WAGE", "Plumber (profile hidden)", ["Plumber"], 3, "This worker has hidden their profile.", { isPublic: false }),
  worker(28, "Unconfirmed Email", "Karachi", "DAILY_WAGE", "Painter (email not confirmed)", ["Painter"], 2, "This worker has not confirmed their email address yet.", { verified: false }),
];

type Employer = {
  name: string;
  email: string;
  company: string;
  city: string;
  industry: string;
  /** The plan to give this employer, and whether it is active or still waiting for an administrator. */
  plan?: { key: EmployerPlan; state: "ACTIVE" | "REQUESTED" | "EXPIRED" };
};

const EMPLOYERS: Employer[] = [
  { name: "Maham Khan", email: "hiring@northstar.example", company: "Northstar Labs", city: "Karachi", industry: "Software", plan: { key: "EMPLOYER_GROWTH", state: "ACTIVE" } },
  { name: "Hamza Qureshi", email: "careers@orbital.example", company: "Orbital Commerce", city: "Lahore", industry: "E-commerce", plan: { key: "EMPLOYER_BUSINESS", state: "ACTIVE" } },
  { name: "Farhan Saeed", email: "basic@demo.example", company: "Saeed Builders", city: "Islamabad", industry: "Construction", plan: { key: "EMPLOYER_BASIC", state: "ACTIVE" } },
  { name: "Nida Rehman", email: "noplan@demo.example", company: "Rehman Traders", city: "Faisalabad", industry: "Trading" },
  { name: "Owais Latif", email: "pending@demo.example", company: "Latif Foods", city: "Multan", industry: "Food", plan: { key: "EMPLOYER_GROWTH", state: "REQUESTED" } },
  { name: "Kiran Abbas", email: "expired@demo.example", company: "Abbas Textiles", city: "Karachi", industry: "Textiles", plan: { key: "EMPLOYER_BASIC", state: "EXPIRED" } },
];

async function main() {
  // Demo accounts share a published password, so they must never reach a live database.
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
    throw new Error("Refusing to seed demo accounts in production. See docs/CONNECT_HR_DEPLOYMENT.md to create the first administrator.");
  }
  if (process.argv.includes("--reset")) {
    console.log("Resetting all application data…");
    await prisma.$transaction([
      prisma.adminAuditLog.deleteMany(),
      prisma.authToken.deleteMany(),
      prisma.jobInvitation.deleteMany(),
      prisma.rateLimit.deleteMany(),
      prisma.payment.deleteMany(),
      prisma.contactUnlock.deleteMany(),
      prisma.subscription.deleteMany(),
      prisma.jobApplication.deleteMany(),
      prisma.job.deleteMany(),
      prisma.candidateProfile.deleteMany(),
      prisma.employerProfile.deleteMany(),
      prisma.user.deleteMany(),
    ]);
  }

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const now = new Date();
  const common = { passwordHash, termsAcceptedAt: now };
  let added = 0;
  const exists = async (email: string, userType: "ADMIN" | "EMPLOYER" | "CANDIDATE") => Boolean(await prisma.user.findUnique({ where: { email_userType: { email, userType } }, select: { id: true } }));

  // ---------------------------------------------------------------- Administrator
  let admin = await prisma.user.findFirst({ where: { userType: "ADMIN" }, select: { id: true, email: true } });
  if (!admin) {
    admin = await prisma.user.create({
      data: { ...common, fullName: "Platform Admin", email: "admin@careermarket.pk", userType: "ADMIN", city: "Karachi", emailVerifiedAt: now },
      select: { id: true, email: true },
    });
    added += 1;
  }

  // ---------------------------------------------------------------- Workers
  const workerIds = new Map<string, string>();
  for (const item of WORKERS) {
    if (await exists(item.email, "CANDIDATE")) continue;
    const user = await prisma.user.create({
      data: {
        ...common,
        fullName: item.name,
        email: item.email,
        phone: item.phone,
        userType: "CANDIDATE",
        city: item.city,
        emailVerifiedAt: item.verified === false ? null : now,
        candidateProfile: {
          create: {
            headline: item.headline,
            summary: item.summary,
            skills: item.skills,
            skillsNormalized: item.skills.map((skill) => skill.toLowerCase()),
            experienceYears: item.years,
            isPublic: item.isPublic ?? true,
            workType: item.workType,
          },
        },
      },
    });
    workerIds.set(item.email, user.id);
    added += 1;
  }

  // ---------------------------------------------------------------- Employers and their plans
  const employerIds = new Map<string, string>();
  for (const item of EMPLOYERS) {
    if (await exists(item.email, "EMPLOYER")) continue;
    const user = await prisma.user.create({
      data: {
        ...common,
        fullName: item.name,
        email: item.email,
        userType: "EMPLOYER",
        city: item.city,
        businessName: item.company,
        emailVerifiedAt: now,
        employerProfile: { create: { companyName: item.company, industry: item.industry } },
      },
    });
    employerIds.set(item.email, user.id);
    added += 1;
    if (!item.plan) continue;
    const plan: SubscriptionPlan = item.plan.key;
    const amount = PLAN_PRICES[item.plan.key];
    if (item.plan.state === "REQUESTED") {
      await prisma.subscription.create({ data: { userId: user.id, plan, status: "REQUESTED", requestedReference: "DEMO-TRANSFER-001" } });
    } else {
      const active = item.plan.state === "ACTIVE";
      await prisma.subscription.create({
        data: {
          userId: user.id,
          plan,
          status: active ? "ACTIVE" : "EXPIRED",
          amount,
          requestedReference: "DEMO-TRANSFER",
          paymentReference: "DEMO-CONFIRMED",
          currentPeriodStart: active ? days(-30) : days(-400),
          currentPeriodEnd: active ? days(335) : days(-35),
          reviewedAt: active ? days(-30) : days(-400),
          reviewedById: admin.id,
        },
      });
    }
  }

  // ---------------------------------------------------------------- Contact unlocks
  // Only between accounts created in this run, so existing accounts are never changed.
  const unlock = async (employerEmail: string, workerEmail: string, data: { status: "UNLOCKED" | "PENDING" | "REJECTED"; daysAgo: number; replaces?: string; reason?: string; note?: string }) => {
    const employerId = employerIds.get(employerEmail);
    const candidateId = workerIds.get(workerEmail);
    if (!employerId || !candidateId) return undefined;
    const employer = EMPLOYERS.find((item) => item.email === employerEmail)!;
    const hireType = WORKERS.find((item) => item.email === workerEmail)!.workType;
    const unlocked = data.status === "UNLOCKED";
    const row = await prisma.contactUnlock.create({
      data: {
        employerId,
        candidateId,
        hireType,
        amount: data.replaces ? 0 : EMPLOYER_PLAN_ACCESS[employer.plan!.key].fees[hireType],
        status: data.status,
        viaTransfer: !data.replaces,
        requestedReference: data.replaces ? null : `DEMO-TXN-${candidateId.slice(-5).toUpperCase()}`,
        paymentReference: unlocked && !data.replaces ? "DEMO-CONFIRMED" : null,
        reviewedById: data.status === "PENDING" || data.replaces ? null : admin.id,
        reviewNote: data.note ?? null,
        unlockedAt: unlocked ? days(-data.daysAgo) : null,
        replacesId: data.replaces ?? null,
        replacementReason: data.reason ?? null,
        createdAt: days(-data.daysAgo),
      },
    });
    return row.id;
  };
  const w = (n: number) => WORKERS[n - 1].email;
  const PRO = "hiring@northstar.example";
  const BUSINESS = "careers@orbital.example";
  const BASIC = "basic@demo.example";
  // Pro: two daily-wage contacts, one salaried hiring with a free replacement, one waiting, one refused.
  await unlock(PRO, w(1), { status: "UNLOCKED", daysAgo: 12 });
  await unlock(PRO, w(2), { status: "UNLOCKED", daysAgo: 5 });
  const hiring = await unlock(PRO, w(16), { status: "UNLOCKED", daysAgo: 20 });
  if (hiring) await unlock(PRO, w(20), { status: "UNLOCKED", daysAgo: 6, replaces: hiring, reason: "The first driver could not start on the agreed date." });
  await unlock(PRO, w(17), { status: "PENDING", daysAgo: 1 });
  await unlock(PRO, w(3), { status: "REJECTED", daysAgo: 3, note: "No transfer with this reference was received." });
  // Business: salaried hirings at the lower fee.
  await unlock(BUSINESS, w(19), { status: "UNLOCKED", daysAgo: 9 });
  await unlock(BUSINESS, w(21), { status: "UNLOCKED", daysAgo: 2 });
  await unlock(BUSINESS, w(4), { status: "PENDING", daysAgo: 0 });
  // Basic: daily-wage workers only.
  await unlock(BASIC, w(7), { status: "UNLOCKED", daysAgo: 4 });
  await unlock(BASIC, w(13), { status: "PENDING", daysAgo: 0 });

  if (added === 0) {
    console.log("Every demo account already exists. Nothing was added. Use \"npm run prisma:seed -- --reset\" to wipe and reseed.");
    return;
  }
  console.log("Seed complete: %d demo accounts added (password for all: %s).", added, DEMO_PASSWORD);
  console.log("  %s  administrator", admin.email);
  console.log("  hiring@northstar.example    employer, Pro plan, unlocked contacts and a replacement");
  console.log("  careers@orbital.example     employer, Business plan");
  console.log("  basic@demo.example          employer, Basic plan (daily-wage workers only)");
  console.log("  noplan@demo.example         employer, no plan");
  console.log("  pending@demo.example        employer, Pro plan waiting for the administrator");
  console.log("  expired@demo.example        employer, Basic plan that has ended");
  console.log("  worker01@demo.example … worker14@demo.example   daily-wage workers");
  console.log("  amina@example.com, worker16@demo.example … worker26@demo.example   salaried workers");
  console.log("  worker27@demo.example (hidden profile), worker28@demo.example (email not confirmed)");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
