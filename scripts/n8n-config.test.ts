// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { mailSettings, prepareWorkflows } from "./n8n-config.mjs";

const NAMES = [
  "signed-convex-call",
  "error-alert",
  "request-notification",
  "send-reminder",
  "overdue-reminders",
];
const load = () =>
  NAMES.map((name) => JSON.parse(readFileSync(`n8n/${name}.json`, "utf8")));
const RESEND = {
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "LendLoop <notices@example.com>",
  EMAIL_ALERTS_TO: "ops@example.com",
};

describe("mailSettings", () => {
  test("uses Mailpit when Resend isn't set up", () => {
    const mail = mailSettings({});
    expect(mail.credential.host).toBe("mailpit");
    expect(mail.from).toBeUndefined();
  });

  test("uses Resend over TLS when all three settings are there", () => {
    const mail = mailSettings(RESEND);
    expect(mail.credential).toEqual({
      host: "smtp.resend.com",
      port: 465,
      secure: true,
      user: "resend",
      password: "re_test",
    });
    expect(mail.from).toBe(RESEND.EMAIL_FROM);
    expect(mail.alertsTo).toBe(RESEND.EMAIL_ALERTS_TO);
  });

  test.each(Object.keys(RESEND))("refuses a setup without %s", (name) => {
    expect(() => mailSettings({ ...RESEND, [name]: "" })).toThrow(name);
  });
});

describe("prepareWorkflows", () => {
  test("changes nothing by default", () => {
    expect(prepareWorkflows(load(), {})).toEqual(load());
  });

  test("sets the sender on every email, and the inbox for alerts", () => {
    const emails = prepareWorkflows(load(), RESEND)
      .flatMap((workflow) => workflow.nodes)
      .filter((node) => node.type === "n8n-nodes-base.emailSend");
    expect(emails).toHaveLength(3);
    for (const { parameters } of emails) {
      expect(parameters.fromEmail).toBe(RESEND.EMAIL_FROM);
    }
    const alert = emails.find((node) => node.name === "Alert the team");
    expect(alert?.parameters.toEmail).toBe(RESEND.EMAIL_ALERTS_TO);
    const owner = emails.find((node) => node.name === "Email the owner");
    expect(owner?.parameters.toEmail).toContain("ownerEmail");
  });

  test("never puts the API key in a workflow", () => {
    expect(JSON.stringify(prepareWorkflows(load(), RESEND))).not.toContain(
      RESEND.RESEND_API_KEY,
    );
  });

  test("points the workflows at another Convex address", () => {
    const text = JSON.stringify(
      prepareWorkflows(load(), {
        N8N_CONVEX_SITE_URL: "https://happy-otter-1.convex.site/",
      }),
    );
    expect(text).toContain("'https://happy-otter-1.convex.site'");
    expect(text).not.toContain("host.docker.internal");
  });

  test.each(["not a url", "ftp://example.com", "https://example.com/path"])(
    "refuses %s as the Convex address",
    (url) => {
      expect(() =>
        prepareWorkflows(load(), { N8N_CONVEX_SITE_URL: url }),
      ).toThrow("N8N_CONVEX_SITE_URL");
    },
  );
});
