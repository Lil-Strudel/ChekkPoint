import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Custom theme keys from styles.css; unregistered, tailwind-merge reads
// text-2xs as a colour and drops it next to text-foreground.
const twMerge = extendTailwindMerge({
	extend: {
		theme: {
			text: ["2xs"],
			shadow: ["glass"],
			blur: ["glass"],
		},
	},
});

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}
