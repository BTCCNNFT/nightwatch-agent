import test from "node:test";
import assert from "node:assert";
import { classifyByRules, parseMajor } from "../src/scan.mjs";

test("classifyByRules assigns severities correctly", () => {
  const items = [
    { title: "Critical security vulnerability CVE-2024-1234", labels: [] },
    { title: "Bug in parser causes crash", labels: [] },
    { title: "Regression test failure", labels: ["bug"] },
    { title: "Add documentation for feature", labels: ["enhancement"] }
  ];

  const classified = classifyByRules(items);
  assert.strictEqual(classified[0].severity, "critical");
  assert.strictEqual(classified[1].severity, "critical"); // or high depending on keyword, crash -> critical
  assert.strictEqual(classified[2].severity, "high");
  assert.strictEqual(classified[3].severity, "normal");
});

test("parseMajor parses version strings correctly", () => {
  assert.strictEqual(parseMajor("^1.2.3"), 1);
  assert.strictEqual(parseMajor("~2.0.0"), 2);
  assert.strictEqual(parseMajor("14.5.1"), 14);
  assert.strictEqual(parseMajor("v3.1.0"), 3);
  assert.strictEqual(parseMajor("invalid"), null);
});
