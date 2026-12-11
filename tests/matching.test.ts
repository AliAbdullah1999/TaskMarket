import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { matchSkills, scoreMatch, searchableText, titlesOverlap } from "../lib/matching";
import { searchCandidates } from "../lib/services/candidates";
import { getRecommendedCandidates, getRecommendedJobs } from "../lib/services/matching";
import { saveCandidateProfile } from "../lib/services/profiles";
import { activateMembership, createJob, createUser, prisma, rejectsWith, resetDb } from "./helpers";

beforeEach(resetDb);
after(() => prisma.$disconnect());

async function candidate(opts: { name: string; skills: string[]; headline?: string; city?: string; isPublic?: boolean; years?: number }) {
  const user = await createUser("CANDIDATE", { fullName: opts.name, city: opts.city ?? "Karachi" });
  await saveCandidateProfile(user, {
    headline: opts.headline ?? "Professional",
    summary: "",
    skills: opts.skills.join(", "),
    experienceYears: opts.years ?? null,
    isPublic: opts.isPublic ?? true,
  });
  return user;
}

async function job(employerId: string, data: { title: string; description: string; requirements?: string; category?: string; city?: string; workplaceType?: "ONSITE" | "REMOTE" }) {
  const created = await createJob(employerId, { title: data.title });
  return prisma.job.update({
    where: { id: created.id },
    data: { description: data.description, requirements: data.requirements ?? null, category: data.category ?? "Technology", city: data.city ?? "Lahore", workplaceType: data.workplaceType ?? "ONSITE" },
  });
}

describe("matching rules", () => {
  test("skills match whole words only, and keep symbols that are part of the name", () => {
    const text = searchableText("Backend Developer", "We use JavaScript, C++ and Node.js. Reporting in Power BI.", ".NET is a plus");
    assert.deepEqual(matchSkills(["Java", "JavaScript", "C++", "C", "node.js", ".NET", "Power BI", "Power"], text), ["JavaScript", "C++", "node.js", ".NET", "Power BI", "Power"]);
    assert.deepEqual(matchSkills(["Excel", "excel", ""], searchableText("Advanced Excel.")), ["Excel"]);
  });

  test("headline and title overlap ignores seniority words", () => {
    assert.equal(titlesOverlap("React developer", "Frontend Developer"), true);
    assert.equal(titlesOverlap("Senior accountant", "Senior Software Engineer"), false);
    assert.equal(titlesOverlap(null, "Accountant"), false);
  });

  test("location alone never makes a job relevant", () => {
    const base = { title: "Chef", description: "Cook meals", category: "Hospitality", city: "Karachi", workplaceType: "ONSITE" };
    const nearby = scoreMatch({ skills: ["SQL"], headline: "Data analyst", city: "Karachi" }, base);
    assert.equal(nearby.relevant, false);
    const skilled = scoreMatch({ skills: ["SQL"], headline: "Data analyst", city: "Karachi" }, { ...base, description: "Cook meals and query SQL" });
    assert.equal(skilled.relevant, true);
    assert.ok(skilled.score > nearby.score);
  });
});

describe("recommended jobs for candidates", () => {
  test("ranks by fit and leaves out applied, closed and hidden jobs", async () => {
    const employer = await createUser("EMPLOYER");
    const suspended = await createUser("EMPLOYER", { status: "SUSPENDED" });
    const me = await candidate({ name: "Sara", skills: ["React", "TypeScript", "SQL"], headline: "Frontend developer", city: "Lahore" });
    const best = await job(employer.id, { title: "Frontend Developer", description: "React and TypeScript with some SQL." });
    const partial = await job(employer.id, { title: "Data Analyst", description: "SQL reporting.", city: "Karachi" });
    await job(employer.id, { title: "Chef", description: "Cook meals for the team.", category: "Hospitality" });
    const applied = await job(employer.id, { title: "React Engineer", description: "React, TypeScript, SQL." });
    await prisma.jobApplication.create({ data: { jobId: applied.id, candidateId: me.id, employerId: employer.id } });
    const closed = await job(employer.id, { title: "React Lead", description: "React, TypeScript, SQL." });
    await prisma.job.update({ where: { id: closed.id }, data: { status: "CLOSED" } });
    await job(suspended.id, { title: "React Developer", description: "React, TypeScript, SQL." });

    const result = await getRecommendedJobs(me.id);
    assert.deepEqual(result.map((item) => item.job.id), [best.id, partial.id]);
    assert.deepEqual(result[0].matchedSkills, ["React", "TypeScript", "SQL"]);
    assert.ok(!("description" in result[0].job));
  });

  test("a candidate with nothing to match on gets no recommendations", async () => {
    const employer = await createUser("EMPLOYER");
    const blank = await createUser("CANDIDATE");
    await job(employer.id, { title: "Anything", description: "Any work at all." });
    assert.deepEqual(await getRecommendedJobs(blank.id), []);
  });

  test("categories of earlier applications count when skills do not match", async () => {
    const employer = await createUser("EMPLOYER");
    const me = await candidate({ name: "Ali", skills: ["Bookkeeping"] });
    const earlier = await job(employer.id, { title: "Clerk", description: "Filing.", category: "Finance" });
    await prisma.jobApplication.create({ data: { jobId: earlier.id, candidateId: me.id, employerId: employer.id } });
    const similar = await job(employer.id, { title: "Payroll Officer", description: "Run payroll.", category: "Finance" });
    await job(employer.id, { title: "Driver", description: "Deliveries.", category: "Logistics" });
    assert.deepEqual((await getRecommendedJobs(me.id)).map((item) => item.job.id), [similar.id]);
  });
});

describe("recommended candidates for employers", () => {
  test("is limited to Employer Growth and to the employer's own jobs", async () => {
    const employer = await createUser("EMPLOYER");
    const other = await createUser("EMPLOYER");
    const person = await createUser("CANDIDATE");
    const mine = await job(employer.id, { title: "Analyst", description: "SQL." });
    const theirs = await job(other.id, { title: "Analyst", description: "SQL." });
    await rejectsWith(getRecommendedCandidates(null, mine.id), /Employer access/);
    await rejectsWith(getRecommendedCandidates(person, mine.id), /Employer access/);
    await rejectsWith(getRecommendedCandidates(employer, mine.id), /Employer Growth/);
    await activateMembership(employer.id, "EMPLOYER_GROWTH");
    await rejectsWith(getRecommendedCandidates(employer, theirs.id), /not found/);
    assert.deepEqual((await getRecommendedCandidates(employer, mine.id)).items, []);
  });

  test("ranks opted-in profiles and leaves out private profiles and applicants", async () => {
    const employer = await createUser("EMPLOYER");
    await activateMembership(employer.id, "EMPLOYER_GROWTH");
    const target = await job(employer.id, { title: "Data Analyst", description: "SQL, Excel and Power BI dashboards." });
    await candidate({ name: "Strong", skills: ["SQL", "Excel", "Power BI"] });
    await candidate({ name: "Partial", skills: ["Excel", "Cooking"] });
    await candidate({ name: "Unrelated", skills: ["Cooking"], headline: "Chef" });
    await candidate({ name: "Private", skills: ["SQL", "Excel", "Power BI"], isPublic: false });
    const applicant = await candidate({ name: "Applicant", skills: ["SQL", "Excel", "Power BI"] });
    await prisma.jobApplication.create({ data: { jobId: target.id, candidateId: applicant.id, employerId: employer.id } });

    const result = await getRecommendedCandidates(employer, target.id);
    assert.deepEqual(result.items.map((item) => item.candidate.user.fullName), ["Strong", "Partial"]);
    assert.deepEqual(result.items[1].matchedSkills, ["Excel"]);
    assert.deepEqual(Object.keys(result.items[0].candidate.user).sort(), ["city", "fullName"]);
  });
});

describe("candidate search ranking", () => {
  test("several skills match any of them, with the most matches first", async () => {
    await candidate({ name: "One", skills: ["React"] });
    await candidate({ name: "Three", skills: ["React", "TypeScript", "SQL"] });
    await candidate({ name: "Two", skills: ["SQL", "React"] });
    await candidate({ name: "None", skills: ["Cooking"] });
    const result = await searchCandidates({ skill: "react, TypeScript, sql, react" });
    assert.deepEqual(result.skills, ["react", "typescript", "sql"]);
    assert.equal(result.sort, "match");
    assert.deepEqual(result.items.map((c) => c.user.fullName), ["Three", "Two", "One"]);
    assert.equal(result.total, 3);
  });

  test("sorts by experience with unknown experience last", async () => {
    await candidate({ name: "Junior", skills: ["SQL"], years: 1 });
    await candidate({ name: "Unknown", skills: ["SQL"] });
    await candidate({ name: "Senior", skills: ["SQL"], years: 9 });
    const result = await searchCandidates({ sort: "experience" });
    assert.deepEqual(result.items.map((c) => c.user.fullName), ["Senior", "Junior", "Unknown"]);
    assert.equal((await searchCandidates({ sort: "nonsense" })).sort, "recent");
  });
});
