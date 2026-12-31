import { Mail, MapPin, Phone } from "lucide-react";
import { STORE } from "@/lib/config";

/** The only place contact details are laid out. The details themselves live in lib/config.ts. */
export const Insta = ({ size = 20 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4.2" /><circle cx="17.2" cy="6.8" r=".9" fill="currentColor" stroke="none" /></svg>;
export function ContactInfo({ className = "", icons = true }: { className?: string; icons?: boolean }) {
  const row = "group/row flex items-start gap-3.5 py-2.5", ic = "mt-[0.2rem] shrink-0 opacity-60 transition-opacity duration-300 group-hover/row:opacity-100";
  return (
    <address className={`not-italic ${className}`}>
      <a href={`tel:${STORE.phone}`} className={row}>{icons && <Phone size={17} strokeWidth={1.5} className={ic} aria-hidden="true" />}<span><span className="sr-only">Phone: </span><span className="thread">{STORE.phoneShown}</span></span></a>
      <a href={`mailto:${STORE.email}`} className={row}>{icons && <Mail size={17} strokeWidth={1.5} className={ic} aria-hidden="true" />}<span className="min-w-0 break-words"><span className="sr-only">Email: </span><span className="thread">{STORE.email}</span></span></a>
      <a href={STORE.maps} target="_blank" rel="noreferrer" className={row}>{icons && <MapPin size={17} strokeWidth={1.5} className={ic} aria-hidden="true" />}<span><span className="sr-only">Address, opens in Google Maps: </span>{STORE.address.map((l) => <span key={l} className="block"><span className="thread">{l}</span></span>)}</span></a>
    </address>
  );
}
