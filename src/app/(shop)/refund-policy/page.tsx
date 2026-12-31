import type { Metadata } from "next";
import Link from "next/link";
import { Help } from "@/components/shell/help";
import { Page, Prose } from "@/components/shell/page";
import { STORE } from "@/lib/config";
export const metadata: Metadata = { title: "Cancellation and refund policy", description: "What you can cancel, what we don't take back, and how we put a damaged, faulty or wrong order right.", alternates: { canonical: "/refund-policy" } };
const mail = <a href={`mailto:${STORE.email}`}>{STORE.email}</a>;
export default function P() {
  return (
    <Page title="Cancellation and refund policy">
      <Prose>
        <h2>Before you order</h2><p>We are a small shop. We do not take returns or exchanges because you changed your mind or because a size does not suit you. Every product page has the measurements we can give, and we are glad to help you choose: <Link href="/contact">ask us first</Link>.</p>
        <h2>Cancelling</h2><p>You can cancel from your order page until the parcel is packed, and you get back everything you paid. If it is already packed, send the request anyway and we will try to stop it.</p>
        <h2>When we put it right</h2><p>Tell us if your order:</p>
        <ul><li>arrived damaged or faulty,</li><li>is not the item, size or colour you ordered,</li><li>is not as we described or showed it,</li><li>has something missing, or</li><li>arrived later than the delivery date we gave you.</li></ul>
        <p>Once we have confirmed the problem, you can have a refund. If we still have the piece, you can choose a replacement instead. If it needs to come back to us, we pay for that.</p>
        <h2>How to tell us</h2>
        <ol><li>Open your order from the confirmation email or <Link href="/account">your account</Link> and choose Report a problem. You can also write to {mail} or call <a href={`tel:${STORE.phone}`}>{STORE.phoneShown}</a>.</li><li>Send a photo or two of the piece and its label if you can. Please tell us soon after it arrives, and leave the piece as it is: both make it easier to see what happened.</li><li>We reply within 48 hours and settle it within one month at the latest.</li></ol>
        <h2>Refunds</h2><p>Money paid online goes back to the account or card you paid from. Your bank decides how quickly it shows up. If you paid in cash, we agree with you by email how to send it.</p>
        <h2>Complaints</h2><p>{STORE.grievanceOfficer ? <>Our grievance officer is {STORE.grievanceOfficer}. Write to </> : <>If you are not happy with our answer, write to </>}{mail}, call <a href={`tel:${STORE.phone}`}>{STORE.phoneShown}</a>, or send a letter to Thread Den, {STORE.address.join(" ")} We confirm that we have your complaint within 48 hours. You can also contact the National Consumer Helpline on <a href="tel:1915">1915</a>.</p>
        <h2>Your legal rights</h2><p>This policy does not take away any right you have under the Consumer Protection Act, 2019 and the rules made under it.</p>
      </Prose>
      <Help />
    </Page>
  );
}
