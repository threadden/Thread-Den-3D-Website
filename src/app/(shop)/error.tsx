"use client";
export default function Error({ reset }: { reset: () => void }) { return <div className="wrap flex min-h-svh flex-col justify-center"><h1 className="title text-5xl">This page didn&apos;t load.</h1><p className="mt-4">Something went wrong on our side. Your bag is safe.</p><button type="button" className="btn mt-6 self-start" onClick={reset}>Try again</button></div>; }
