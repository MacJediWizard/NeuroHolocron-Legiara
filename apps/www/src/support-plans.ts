// Generated from fork/www by fork/brand.mjs; the payment links come from fork/brand.json.
export const SUPPORT_EMAIL = "support@legiara.com";

export type SupportPlan = { name: string; price: string; about: string; paymentUrl: string };

const PLANS: Record<string, SupportPlan> = {
  supporter: {
    name: "Supporter",
    price: "$25",
    about: `Support Legiara's development. Email ${SUPPORT_EMAIL} for help with your self-hosted server.`,
    paymentUrl: "https://pay.macjediwizard.com/b/aFa3cx8k5eXK6FA53hfUQ01",
  },
  "priority-support": {
    name: "Priority Support",
    price: "$100",
    about: `Priority email support for your self-hosted Legiara server at ${SUPPORT_EMAIL}.`,
    paymentUrl: "https://pay.macjediwizard.com/b/28E5kF2ZLbLy3toeDRfUQ00",
  },
};

export const supportPaths = () =>
  Object.entries(PLANS).map(([support, plan]) => ({ params: { support }, props: plan }));
