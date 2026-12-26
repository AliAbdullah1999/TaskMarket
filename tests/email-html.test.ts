import assert from "node:assert/strict";
import { test } from "node:test";
import { emailHtml } from "../lib/email";

test("The HTML email shows the same words as the plain text, escaped", () => {
  const html = emailHtml("Confirm <your> email", "Hello Ali & co,\n\nYour code is below.\n\n123456\n\n<script>alert(1)</script>");
  assert.ok(html.includes("Confirm &lt;your&gt; email"));
  assert.ok(html.includes("Hello Ali &amp; co,"));
  assert.ok(html.includes(">123456</p>"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
});

test("A paragraph that is only a link becomes a button, and links inside text stay readable", () => {
  const html = emailHtml("Reset your password", "Use this link:\n\nhttps://example.test/reset-password?token=a&b=1\n\nOr visit https://example.test/login today.");
  assert.ok(html.includes('<a href="https://example.test/reset-password?token=a&amp;b=1"'));
  assert.ok(html.includes(">Open link</a>"));
  assert.ok(html.includes('<a href="https://example.test/login" style="color:#1D5FB4">https://example.test/login</a>'));
});
