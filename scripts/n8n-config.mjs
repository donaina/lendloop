// The settings `npm run n8n:setup` applies to n8n, kept apart so they can be tested.

const DEFAULT_CONVEX_SITE_URL = "http://host.docker.internal:3211";
const RESEND_SETTINGS = ["RESEND_API_KEY", "EMAIL_FROM", "EMAIL_ALERTS_TO"];

/**
 * Mailpit unless Resend is fully set up. A half-finished setup is refused, so
 * nobody thinks real emails are going out when they aren't.
 *
 * @param {Record<string, string | undefined>} env
 */
export function mailSettings(env) {
  const missing = RESEND_SETTINGS.filter((name) => !env[name]);
  if (missing.length === RESEND_SETTINGS.length) {
    return {
      credential: {
        host: "mailpit",
        port: 1025,
        secure: false,
        disableStartTls: true,
      },
    };
  }
  if (missing.length > 0) {
    throw new Error(`To send with Resend, also set: ${missing.join(", ")}`);
  }
  return {
    credential: {
      host: "smtp.resend.com",
      port: 465,
      secure: true,
      user: "resend",
      password: env.RESEND_API_KEY,
    },
    from: env.EMAIL_FROM,
    alertsTo: env.EMAIL_ALERTS_TO,
  };
}

/** @param {string} value */
function convexOrigin(value) {
  const url = URL.canParse(value) ? new URL(value) : null;
  const isOrigin =
    url !== null &&
    ["http:", "https:"].includes(url.protocol) &&
    url.pathname === "/" &&
    !url.search &&
    !url.hash;
  if (!isOrigin) {
    throw new Error(
      "N8N_CONVEX_SITE_URL must be an address with no path, like https://<name>.convex.site",
    );
  }
  return url.origin;
}

/**
 * Returns the workflows with this setup's sender, alert inbox and Convex
 * address filled in. The files in n8n/ keep their local defaults.
 *
 * @param {any[]} workflows
 * @param {Record<string, string | undefined>} env
 */
export function prepareWorkflows(workflows, env) {
  const { from, alertsTo } = mailSettings(env);
  const convexSiteUrl = convexOrigin(
    env.N8N_CONVEX_SITE_URL || DEFAULT_CONVEX_SITE_URL,
  );
  const prepared = structuredClone(workflows);
  let addresses = 0;
  for (const node of prepared.flatMap((workflow) => workflow.nodes)) {
    const { parameters } = node;
    if (from && node.type === "n8n-nodes-base.emailSend") {
      parameters.fromEmail = from;
      if (node.name === "Alert the team") parameters.toEmail = alertsTo;
    }
    if (parameters.jsCode?.includes(`'${DEFAULT_CONVEX_SITE_URL}'`)) {
      addresses++;
      parameters.jsCode = parameters.jsCode.replace(
        `'${DEFAULT_CONVEX_SITE_URL}'`,
        `'${convexSiteUrl}'`,
      );
    }
  }
  if (addresses !== 1) {
    throw new Error("Expected one Convex address in the workflows in n8n/.");
  }
  return prepared;
}
