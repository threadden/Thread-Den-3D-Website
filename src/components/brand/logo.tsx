import { MONOGRAM, WORDMARK } from "./paths";
export const Monogram = ({ className = "" }: { className?: string }) => <svg viewBox={`0 0 ${MONOGRAM.w} ${MONOGRAM.h}`} className={className} fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d={MONOGRAM.d} /></svg>;
export const Wordmark = ({ className = "" }: { className?: string }) => <svg viewBox={`0 0 ${WORDMARK.w} ${WORDMARK.h}`} className={className} fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d={WORDMARK.d} /></svg>;
