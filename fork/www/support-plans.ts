// Generated from fork/www by fork/brand.mjs; the payment links come from fork/brand.json.
export const SUPPORT_EMAIL = "support@__DOMAIN__";

export type SupportPlan = { name: string; price: string; about: string; paymentUrl: string };

const PLANS: Record<string, SupportPlan> = {
  supporter: {
    name: "Supporter",
    price: "$25",
    about: `Support __NAME__'s development. Email ${SUPPORT_EMAIL} for help with your self-hosted server.`,
    paymentUrl: "__SUPPORTER_URL__",
  },
  "priority-support": {
    name: "Priority Support",
    price: "$100",
    about: `Priority email support for your self-hosted __NAME__ server at ${SUPPORT_EMAIL}.`,
    paymentUrl: "__PRIORITY_SUPPORT_URL__",
  },
};

export const supportPaths = () =>
  Object.entries(PLANS).map(([support, plan]) => ({ params: { support }, props: plan }));
