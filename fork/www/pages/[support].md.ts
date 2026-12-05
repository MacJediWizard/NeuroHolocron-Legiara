import type { APIRoute } from "astro";
import { SITE_NAME } from "../site";
import type { SupportPlan } from "../support-plans";
import { SUPPORT_EMAIL, supportPaths } from "../support-plans";

export const getStaticPaths = supportPaths;

export const GET: APIRoute<SupportPlan> = ({ props }) =>
  new Response(
    `# ${SITE_NAME} ${props.name}

${props.price} per month. ${props.about}

${props.paymentUrl ? `[Continue to payment](${props.paymentUrl})` : `Subscriptions are not open yet. Email ${SUPPORT_EMAIL}.`}
`,
    { headers: { "Content-Type": "text/markdown; charset=utf-8" } },
  );
