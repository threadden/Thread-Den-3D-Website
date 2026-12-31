import type { ReactNode } from "react";
export function Page({ title, lead, children, wide }: { title: string; lead?: ReactNode; children: ReactNode; wide?: boolean }) {
  return <div className="wrap pb-28 pt-28 md:pt-36"><h1 className="title text-5xl md:text-7xl">{title}</h1>{lead && <p className="mt-4 max-w-[56ch] text-lg">{lead}</p>}<div className={`mt-10 ${wide ? "" : "max-w-[44rem]"}`}>{children}</div></div>;
}
export const Prose = ({ children }: { children: ReactNode }) => <div className="space-y-4 [&_a]:underline [&_a]:underline-offset-4 [&_h2]:pt-7 [&_h2]:text-2xl [&_h2]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_ol]:space-y-1 [&_ul]:list-disc [&_p]:max-w-[68ch]">{children}</div>;
