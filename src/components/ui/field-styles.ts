/** Border, fill, focus ring and disabled state shared by every text-like form control. */
export const fieldBase =
	"border-input bg-surface text-foreground w-full rounded-xl border text-sm shadow-xs transition-colors outline-hidden focus-visible:border-ring focus-visible:ring-ring/40 focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50";

export const singleLineField = `${fieldBase} placeholder:text-muted-foreground flex h-9 px-3 py-1.5`;

export const multiLineField = `${fieldBase} placeholder:text-muted-foreground flex min-h-28 px-3 py-2`;
