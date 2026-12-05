import { HelpContent } from "./help-content";

export const metadata = {
  title: "Help – Karachi Mart Online",
  description: "How to order, track your order, delivery charges, exchanges, order problems and selling on Karachi Mart Online.",
  alternates: { canonical: "/help" },
};

export default function HelpPage() {
  return <HelpContent />;
}
