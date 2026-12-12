import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";
import { testOutbox } from "../lib/email";
import { verifyPassword } from "../lib/password";
import { authenticate, changePassword, registerUser } from "../lib/services/accounts";
import { addLinkedAccount, getLinkedAccount, switchToLinkedAccount } from "../lib/services/linked-accounts";
import { requestPasswordReset, resetPasswordWithToken } from "../lib/services/recovery";
import { prisma, rejectsWith, resetDb } from "./helpers";

const worker = {
  fullName: "Bilal Ahmed",
  email: "bilal@example.com",
  phone: "03001234567",
  city: "Lahore",
  password: "secret123",
  userType: "CANDIDATE",
  businessName: "",
  acceptTerms: true,
};
const employer = { ...worker, userType: "EMPLOYER", businessName: "Bilal Traders" };

beforeEach(async () => {
  await resetDb();
  testOutbox.length = 0;
});
after(() => prisma.$disconnect());

const stored = (id: string) => prisma.user.findUniqueOrThrow({ where: { id } });

describe("registering a second account on one email", () => {
  test("an employer email can register as a worker with the same password", async () => {
    const first = await registerUser(employer);
    await prisma.user.update({ where: { id: first.id }, data: { emailVerifiedAt: new Date() } });
    const second = await registerUser(worker);
    const [a, b] = [await stored(first.id), await stored(second.id)];
    assert.equal(b.userType, "CANDIDATE");
    assert.equal(b.email, a.email);
    assert.equal(b.passwordHash, a.passwordHash);
    assert.ok(b.emailVerifiedAt, "the confirmed address carries over");
    assert.ok(await prisma.candidateProfile.findUnique({ where: { userId: second.id } }));
  });

  test("and a worker email can register as an employer", async () => {
    await registerUser(worker);
    const second = await registerUser(employer);
    assert.equal((await prisma.employerProfile.findUniqueOrThrow({ where: { userId: second.id } })).companyName, "Bilal Traders");
  });

  test("a different password is refused, so a stranger cannot attach an account to your email", async () => {
    await registerUser(worker);
    await rejectsWith(registerUser({ ...employer, password: "another456" }), /enter the password you use/);
    assert.equal(await prisma.user.count(), 1);
  });

  test("the same role twice is still a duplicate", async () => {
    await registerUser(worker);
    await registerUser(employer);
    await rejectsWith(registerUser(worker), /already exists/);
    await rejectsWith(registerUser(employer), /already exists/);
  });

  test("an administrator's email cannot gain a second account", async () => {
    const first = await registerUser(worker);
    await prisma.user.update({ where: { id: first.id }, data: { userType: "ADMIN" } });
    await rejectsWith(registerUser(employer), /already exists/);
  });
});

describe("adding an account while signed in", () => {
  test("needs the current password and a company name", async () => {
    const first = await registerUser(worker);
    await rejectsWith(addLinkedAccount(first, { currentPassword: "wrong1234", businessName: "Bilal Traders" }), /current password is incorrect/);
    await rejectsWith(addLinkedAccount(first, { currentPassword: worker.password, businessName: "" }), /company name/);
    const added = await addLinkedAccount(first, { currentPassword: worker.password, businessName: "Bilal Traders" });
    assert.equal(added.userType, "EMPLOYER");
    assert.equal((await getLinkedAccount(await stored(first.id)))?.id, added.id);
    await rejectsWith(addLinkedAccount(first, { currentPassword: worker.password, businessName: "Again Ltd" }), /already have an employer account/);
  });

  test("an employer adds a worker account without extra details", async () => {
    const first = await registerUser(employer);
    const added = await addLinkedAccount(first, { currentPassword: employer.password, businessName: "" });
    assert.equal(added.userType, "CANDIDATE");
  });
});

describe("signing in and switching", () => {
  test("sign-in opens the account used most recently", async () => {
    const first = await registerUser(worker);
    const second = await registerUser(employer);
    await prisma.user.update({ where: { id: first.id }, data: { lastSignInAt: new Date("2026-01-01T00:00:00Z") } });
    await prisma.user.update({ where: { id: second.id }, data: { lastSignInAt: new Date("2026-06-01T00:00:00Z") } });
    assert.equal((await authenticate(worker.email, worker.password)).id, second.id);
    await switchToLinkedAccount(second);
    assert.equal((await authenticate(worker.email, worker.password)).id, first.id);
  });

  test("a suspended account is skipped and cannot be switched to", async () => {
    const first = await registerUser(worker);
    const second = await registerUser(employer);
    await prisma.user.update({ where: { id: second.id }, data: { status: "SUSPENDED" } });
    assert.equal((await authenticate(worker.email, worker.password)).id, first.id);
    await rejectsWith(switchToLinkedAccount(first), /suspended/);
  });

  test("switching asks for the code when only the other account has two-step sign-in", async () => {
    const first = await registerUser(worker);
    const second = await registerUser(employer);
    assert.deepEqual({ ...(await switchToLinkedAccount(first)) }.needsCode, false);
    await prisma.user.update({ where: { id: second.id }, data: { totpEnabledAt: new Date() } });
    const target = await switchToLinkedAccount(first);
    assert.equal(target.id, second.id);
    assert.equal(target.needsCode, true);
  });

  test("there is nothing to switch to without a second account", async () => {
    const first = await registerUser(worker);
    await rejectsWith(switchToLinkedAccount(first), /do not have another account/);
  });
});

describe("one password for both accounts", () => {
  test("changing it changes both and signs the other account out", async () => {
    const first = await registerUser(worker);
    const second = await registerUser(employer);
    await changePassword(first, { currentPassword: worker.password, newPassword: "brandnew789" });
    for (const id of [first.id, second.id]) {
      const user = await stored(id);
      assert.ok(await verifyPassword("brandnew789", user.passwordHash));
      assert.equal(user.sessionVersion, 1);
    }
  });

  test("a reset link resets both", async () => {
    const first = await registerUser(worker);
    const second = await registerUser(employer);
    await requestPasswordReset(worker.email);
    assert.equal(testOutbox.length, 1);
    const token = /token=([\w-]+)/.exec(testOutbox[0]!.text)![1]!;
    await resetPasswordWithToken({ token, newPassword: "afterreset456" });
    for (const id of [first.id, second.id]) {
      const user = await stored(id);
      assert.ok(await verifyPassword("afterreset456", user.passwordHash));
      assert.ok(user.emailVerifiedAt);
    }
  });
});
